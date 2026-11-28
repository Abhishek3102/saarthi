"""Money SOS routes: assess the emergency, then execute only approved steps."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core import persona as persona_engine
from app.core import sos_engine
from app.db.database import get_db
from app.db.models import Calculation, ConsentGrant, Document, LoanEntry, SosPlan, User
from app.services import gemini_service

router = APIRouter(prefix="/sos", tags=["sos"])


def _case_context(db: Session, case_id: str, user: User) -> dict:
    case = None
    for c in user.cases:
        if c.id == case_id:
            case = c
            break
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    docs = db.query(Document).filter(Document.case_id == case.id).all()
    calcs = db.query(Calculation).filter(Calculation.case_id == case.id).order_by(Calculation.created_at).all()
    policy = next((d.extracted_json for d in docs if d.doc_type == "POLICY"), None)
    latest_estimate = next(
        (c.output_json for c in reversed(calcs) if c.kind == "room_estimate"), None
    )
    return {"case": case, "policy": policy, "latest_estimate": latest_estimate}


def _debt_summary(db: Session, user: User) -> dict:
    loans = db.query(LoanEntry).filter(LoanEntry.user_id == user.id, LoanEntry.status == "active").all()
    from app.core import debt_engine

    profile = user.profile_json or {}
    income = float(profile.get("family_income") or profile.get("self_income") or 0)
    return debt_engine.summarise_loans(
        [{"amount": l.amount, "apr": l.apr, "tenure_months": l.tenure_months,
          "emi": l.emi, "purpose": l.purpose, "is_refinance": l.is_refinance,
          "status": l.status} for l in loans],
        income,
    )


@router.post("/assess")
def assess(payload: dict, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """One button: read the case, compute the real gap, rank the plan."""
    case_id = str(payload.get("case_id", ""))
    if not case_id:
        raise HTTPException(status_code=400, detail="Open a case first.")
    ctx = _case_context(db, case_id, user)
    case = ctx["case"]
    estimate = ctx["latest_estimate"] or {}
    family_share = float(estimate.get("family_pays") or 0)
    insurer_approved = float(payload.get("insurer_approved") or 0)
    deposit_demanded = float(payload.get("deposit_demanded") or 0)
    liquid_funds = float(payload.get("liquid_funds") or 0)

    gap = sos_engine.compute_gap(deposit_demanded, insurer_approved, family_share, liquid_funds)

    profile = user.profile_json or {}
    debt = _debt_summary(db, user)
    seg = persona_engine.classify(
        profile,
        debt_summary=debt,
        case_context={
            "has_active_case": True,
            "entry_mode": case.entry_mode,
            "gap_amount": gap["gap"],
        },
    )

    challengeable = 0.0
    audit = next((c.output_json for c in reversed(
        db.query(Calculation).filter(Calculation.case_id == case.id, Calculation.kind == "deduction_audit").all()
    )), None)
    if audit:
        challengeable = float(audit.get("totals", {}).get("challengeable", 0))

    savings_available = float(payload.get("savings_available") or 0)
    savings_buffer = float(payload.get("savings_buffer") or max(profile.get("family_income", 0) * 0.5, 10000))
    plan = sos_engine.build_sos_plan(
        gap, seg["persona"], float(profile.get("family_income") or 0),
        challengeable_amount=challengeable,
        savings_available=savings_available,
        savings_buffer=savings_buffer,
    )

    saved = SosPlan(
        user_id=user.id, case_id=case.id, gap_json=gap, plan_json=plan,
        approved_steps=[], status="drafted",
    )
    db.add(saved)
    db.commit()
    db.refresh(saved)

    return {
        "plan_id": saved.id,
        "scene": {
            "time": "11:40 PM",
            "setting": "Hospital billing desk, ICU on the floor above",
            "demand": deposit_demanded,
        },
        "persona": seg,
        "gap": gap,
        "plan": plan,
        "profile_precise": bool(user.profile_shared),
    }


@router.post("/execute")
async def execute(payload: dict, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Execute only the steps the user approved; record each consent grant."""
    plan_id = str(payload.get("plan_id", ""))
    approved_keys = list(payload.get("approved_steps", []))
    plan_row = (
        db.query(SosPlan).filter(SosPlan.id == plan_id, SosPlan.user_id == user.id).first()
    )
    if plan_row is None:
        raise HTTPException(status_code=404, detail="Plan not found")

    plan = plan_row.plan_json
    executed = []
    for s in plan.get("steps", []):
        if s["key"] in approved_keys:
            draft = None
            if s["kind"] == "recover":
                draft = await gemini_service.draft_appeal({
                    "task": "deduction query letter",
                    "amount": s["applied_if_approved"],
                    "detail": s["detail"],
                })
            elif s["kind"] == "negotiate":
                draft = (
                    f"Respected Billing Officer, we are arranging funds for {plan_row.case_id and 'this treatment'}. "
                    f"We request an itemised final bill and any discount or 0% instalment plan available. "
                    f"An amount of Rs {s['applied_if_approved']:,.0f} is being arranged through the steps above."
                )
            executed.append({
                "key": s["key"],
                "title": s["title"],
                "applied": s["applied_if_approved"],
                "draft": draft,
            })
            db.add(ConsentGrant(user_id=user.id, purpose=f"sos_step:{s['key']}", granted=True))

    plan_row.approved_steps = approved_keys
    plan_row.status = "executed" if approved_keys else "drafted"
    db.commit()
    return {"executed": executed, "status": plan_row.status}
