"""Debt Safety Radar routes: loan inventory, exposure score, harassment diary."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from app.db.database import MongoSession

from app.api.deps import get_current_user
from app.core import debt_engine, persona as persona_engine
from app.db.database import get_db
from app.db.models import HarassmentLog, LoanEntry, User

router = APIRouter(prefix="/debt", tags=["debt"])


def _active_loans(db: MongoSession, user: User) -> list[LoanEntry]:
    return (
        db.query(LoanEntry)
        .filter(LoanEntry.user_id == user.id, LoanEntry.status == "active")
        .order_by(LoanEntry.created_at)
        .all()
    )


@router.get("/overview")
def overview(user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Everything the Radar UI needs in one call."""
    loans = _active_loans(db, user)
    profile = user.profile_json or {}
    income = float(profile.get("family_income") or profile.get("self_income") or 0)
    summary = debt_engine.summarise_loans(
        [{"amount": l.amount, "apr": l.apr, "tenure_months": l.tenure_months,
          "emi": l.emi, "purpose": l.purpose, "is_refinance": l.is_refinance,
          "status": l.status} for l in loans],
        income,
    )
    seg = persona_engine.classify(profile, debt_summary=summary)
    score = debt_engine.exposure_score(summary, seg["persona"])
    harassment = db.query(HarassmentLog).filter(HarassmentLog.user_id == user.id).order_by(
        HarassmentLog.created_at.desc()
    ).all()
    return {
        "loans": [
            {"id": l.id, "lender": l.lender, "amount": l.amount, "apr": l.apr,
             "tenure_months": l.tenure_months, "emi": l.emi, "purpose": l.purpose,
             "is_refinance": l.is_refinance, "started_at": l.started_at}
            for l in loans
        ],
        "summary": summary,
        "persona": seg,
        "exposure": score,
        "exit_plan": debt_engine.exit_plan(summary, seg["persona"]),
        "rights": debt_engine.RBI_RIGHTS,
        "harassment": [
            {"id": h.id, "lender": h.lender, "happened_on": h.happened_on,
             "nature": h.nature, "notes": h.notes}
            for h in harassment
        ],
        "harassment_types": debt_engine.HARASSMENT_TYPES,
        "profile_precise": bool(user.profile_shared),
    }


@router.post("/loans")
def add_loan(payload: dict, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    amount = float(payload.get("amount") or 0)
    if amount <= 0:
        raise HTTPException(status_code=422, detail="Loan amount must be positive.")
    apr = float(payload.get("apr") or 0)
    tenure = int(payload.get("tenure_months") or 0)
    from app.core.rules_engine import emi as emi_fn

    loan = LoanEntry(
        user_id=user.id,
        lender=str(payload.get("lender", ""))[:120],
        amount=amount,
        apr=apr,
        tenure_months=tenure,
        emi=emi_fn(amount, apr, tenure) if tenure > 0 else 0,
        purpose=str(payload.get("purpose", "other"))[:40],
        is_refinance=bool(payload.get("is_refinance", False)),
        started_at=str(payload.get("started_at", ""))[:20],
    )
    db.add(loan)
    db.commit()
    return {"id": loan.id}


@router.delete("/loans/{loan_id}")
def close_loan(loan_id: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    loan = db.query(LoanEntry).filter(LoanEntry.id == loan_id, LoanEntry.user_id == user.id).first()
    if loan is None:
        raise HTTPException(status_code=404, detail="Loan not found")
    loan.status = "closed"
    db.commit()
    return {"ok": True}


@router.post("/harassment")
def log_harassment(payload: dict, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    entry = HarassmentLog(
        user_id=user.id,
        lender=str(payload.get("lender", ""))[:120],
        happened_on=str(payload.get("happened_on", ""))[:20],
        nature=str(payload.get("nature", "repeated_calls"))[:40],
        notes=str(payload.get("notes", ""))[:2000],
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id}


@router.get("/grievance")
def grievance(lender: str = "", user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Draft the RBI-2025 grievance letter from the harassment diary."""
    incidents = (
        db.query(HarassmentLog)
        .filter(HarassmentLog.user_id == user.id)
        .order_by(HarassmentLog.created_at)
        .all()
    )
    letter = debt_engine.grievance_letter(
        user.name, lender,
        [{"nature": i.nature, "happened_on": i.happened_on, "notes": i.notes} for i in incidents],
    )
    return {"letter": letter, "incidents": len(incidents)}
