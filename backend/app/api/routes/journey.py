"""Journey endpoints: estimate, audit, gap ladder, loans, prepay, appeal, recovery.

All arithmetic is delegated to app.core.rules_engine. The LLM only drafts.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from app.db.database import MongoSession

from app.api.deps import get_case_owned, get_current_user
from app.core import rules_engine
from app.core.blockchain import anchor_hash
from app.core.privacy import consent_anchor_hash
from app.db.database import get_db
from app.db.models import Calculation, Case, Document, LoanAndRecovery, PrivacyAuditLog, User
from app.schemas.schemas import AuditIn, GapLadderIn, LoanIn, PrepayIn, RecoverySimulateIn, RoomEstimateIn
from app.services import gemini_service
from app.services.notify_service import recovery_message, send_urgent_sms

router = APIRouter(prefix="/cases", tags=["journey"])


def _policy_from_case(db: MongoSession, case: Case) -> rules_engine.PolicyTerms | None:
    doc = (
        db.query(Document)
        .filter(Document.case_id == case.id, Document.doc_type == "POLICY")
        .order_by(Document.created_at.desc())
        .first()
    )
    if not doc or not doc.extracted_json:
        return None
    x = doc.extracted_json
    return rules_engine.PolicyTerms(
        sum_insured=float(x.get("sum_insured") or 500000),
        room_rent_limit_per_day=float(x.get("room_rent_limit_per_day") or 3000),
        copay_percent=float(x.get("copay_percent") or 0),
        proportionate_deduction=bool(x.get("proportionate_deduction", True)),
        icu_limit_per_day=x.get("icu_limit_per_day"),
    )


def _record(db: MongoSession, case: Case, kind: str, data_in: dict, data_out: dict) -> None:
    db.add(Calculation(case_id=case.id, kind=kind, input_json=data_in, output_json=data_out))


@router.post("/{case_id}/estimate")
def estimate(case_id: str, payload: RoomEstimateIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    policy = _policy_from_case(db, case)
    if not policy:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Upload a POLICY document first so the rules engine has real terms")

    lines = [
        rules_engine.BillLine(
            category=str(l.get("category", "other")),
            description=str(l.get("description", "")),
            amount=float(l.get("amount", 0)),
            quantity=float(l.get("quantity", 1)),
        )
        for l in payload.bill_lines
    ]
    result = rules_engine.estimate_room_stay(policy, lines, payload.room_rent_per_day, payload.stay_days)
    out = result.__dict__ | {"policy": {"sum_insured": policy.sum_insured,
                                        "room_rent_limit_per_day": policy.room_rent_limit_per_day,
                                        "copay_percent": policy.copay_percent}}
    _record(db, case, "room_estimate", payload.model_dump(), out)
    case.stage = "REDUCE"
    db.commit()
    return out


@router.post("/{case_id}/audit")
def audit(case_id: str, payload: AuditIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    policy = _policy_from_case(db, case)
    if not policy:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Upload a POLICY document first")
    result = rules_engine.audit_deductions(payload.deductions, policy, payload.room_rent_per_day)
    _record(db, case, "deduction_audit", payload.model_dump(), result)
    case.stage = "RECOVER"
    db.commit()
    return result


@router.post("/{case_id}/gap-ladder")
def gap_ladder(case_id: str, payload: GapLadderIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    result = rules_engine.build_gap_ladder(**payload.model_dump())
    _record(db, case, "gap_ladder", payload.model_dump(), result)
    case.stage = "COVER"
    db.commit()
    return result


@router.post("/{case_id}/loan")
def create_loan(case_id: str, payload: LoanIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    schedule = rules_engine.amortize(payload.principal, payload.apr, payload.tenure_months)
    loan = (
        db.query(LoanAndRecovery).filter(LoanAndRecovery.case_id == case.id).first()
        or LoanAndRecovery(case_id=case.id)
    )
    loan.principal = payload.principal
    loan.apr = payload.apr
    loan.tenure_months = payload.tenure_months
    loan.emi = schedule["emi"]
    loan.total_interest_original = schedule["total_interest"]
    loan.status = "active"
    db.add(loan)
    _record(db, case, "loan", payload.model_dump(), schedule)
    db.commit()
    return schedule


@router.post("/{case_id}/loan/prepay")
def prepay(case_id: str, payload: PrepayIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    case = get_case_owned(case_id, user, db)
    loan = db.query(LoanAndRecovery).filter(LoanAndRecovery.case_id == case.id).first()
    if not loan:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Create the loan first")
    result = rules_engine.simulate_prepay(loan.principal, loan.apr, loan.tenure_months,
                                          payload.prepay_amount, payload.after_emi)
    loan.recovery_amount = payload.prepay_amount
    loan.prepaid_after_emi = payload.after_emi
    loan.revised_tenure_months = result["revised_tenure_months"]
    loan.revised_total_interest = result["revised_total_interest"]
    loan.interest_saved = result["interest_saved"]
    loan.status = "prepaid"
    _record(db, case, "prepay", payload.model_dump(), result)
    db.commit()
    return result


@router.post("/{case_id}/recovery/simulate")
def simulate_recovery(case_id: str, payload: RecoverySimulateIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Demo trigger: insurer credits the disputed amount (mocked, labelled)."""
    case = get_case_owned(case_id, user, db)
    msg = recovery_message(case.patient_name, payload.amount)
    sms = send_urgent_sms(user.phone or "+910000000000", msg)
    ts = case.timestamps_json or {}
    ts["recovery_credit"] = datetime.now(timezone.utc).isoformat()
    case.timestamps_json = ts
    case.stage = "RECOVER"
    db.add(PrivacyAuditLog(
        user_id=user.id, case_id=case.id, action="recovery_credit_simulated",
        fields_shared=[], purpose="demo",
        consent_timestamp=datetime.now(timezone.utc), prev_hash="", current_hash="",
    ))
    db.commit()
    return {"amount": payload.amount, "sms": sms, "next": "prepay"}


@router.post("/{case_id}/appeal")
async def build_appeal(case_id: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Evidence-backed grievance letter. AI drafts from engine facts only."""
    case = get_case_owned(case_id, user, db)
    policy = _policy_from_case(db, case)
    audits = (
        db.query(Calculation)
        .filter(Calculation.case_id == case.id, Calculation.kind == "deduction_audit")
        .order_by(Calculation.created_at.desc())
        .first()
    )
    if not policy or not audits:
        from fastapi import HTTPException
        raise HTTPException(status_code=400, detail="Run the deduction audit first")

    facts = {
        "patient": case.patient_name,
        "hospital": case.hospital_name,
        "policy": {"sum_insured": policy.sum_insured,
                   "room_rent_limit_per_day": policy.room_rent_limit_per_day,
                   "copay_percent": policy.copay_percent},
        "audit": audits.output_json,
        "citations": [
            "IRDAI 2020 guidance: room-rent proportionate cuts must not apply to pharmacy, implants, devices or diagnostics.",
            "IRDAI circular, May 2024: cashless decision within 1 hour; discharge approval within 3 hours.",
            "Insurance Ombudsman: free complaint possible after 15 days without insurer resolution, awards up to Rs 50 lakh.",
        ],
        "today": datetime.now(timezone.utc).date().isoformat(),
    }
    letter = await gemini_service.draft_appeal(facts)
    ai_mode = "live_gateway" if letter else "template_fallback"
    if not letter:
        challengeable = facts["audit"]["totals"]["challengeable"]
        letter = (
            f"To: The Grievance Redressal Officer\n\n"
            f"Subject: Wrongful deduction of Rs {challengeable:,.0f} in claim for {case.patient_name}\n\n"
            f"Sir/Madam,\n\nOur final bill for {case.patient_name} ({case.hospital_name}) was audited. "
            f"Deductions totalling Rs {challengeable:,.0f} apply the room-rent proportionate cut to "
            "medicines, implants and diagnostics, contrary to IRDAI 2020 guidance and the policy wording. "
            "We request reversal of these deductions within 15 days, failing which we will approach the "
            "Insurance Ombudsman (free of cost, awards up to Rs 50 lakh).\n\n"
            "Evidence: line-item audit attached, each amount traced to its bill line and policy clause.\n\n"
            "Regards,\nThe family of " + case.patient_name
        )
    commitment = consent_anchor_hash(letter, datetime.now(timezone.utc).isoformat(), [])
    anchor = anchor_hash(commitment, "appeal_drafted")
    _record(db, case, "appeal", {"facts": facts}, {"letter": letter, "anchor": anchor})
    db.commit()
    return {"letter": letter, "ai_mode": ai_mode, "anchor": anchor,
            "escalation_clock_days": 15}
