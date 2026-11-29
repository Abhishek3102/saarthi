"""Rejection Shield routes: pre-claim scoring and the rejection registry."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from app.db.database import MongoSession

from app.api.deps import get_current_user
from app.core import shield_engine
from app.db.database import get_db
from app.db.models import RejectionRecord, User

router = APIRouter(prefix="/shield", tags=["shield"])


@router.post("/score")
def score(payload: dict, user: User = Depends(get_current_user)):
    """Score a claim's rejection risk from the pre-submission checklist."""
    checks = payload.get("checks", {})
    return shield_engine.score_claim(checks)


@router.post("/rejections")
def record_rejection(payload: dict, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Log a rejection reason into Saarthi's registry (the data IRDAI lacks)."""
    reason = str(payload.get("reason_code", "other"))
    if reason not in shield_engine.REJECTION_REASONS:
        reason = "other"
    rec = RejectionRecord(
        user_id=user.id,
        case_id=str(payload.get("case_id", "")),
        insurer=str(payload.get("insurer", ""))[:120],
        reason_code=reason,
        amount_denied=float(payload.get("amount_denied") or 0),
        notes=str(payload.get("notes", ""))[:2000],
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "defence": shield_engine.REJECTION_REASONS[reason]["defence"]}


@router.get("/rejections")
def list_rejections(user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """The user's own rejections plus the anonymised aggregate."""
    rows = (
        db.query(RejectionRecord)
        .filter(RejectionRecord.user_id == user.id)
        .order_by(RejectionRecord.created_at.desc())
        .all()
    )
    mine = [
        {"id": r.id, "case_id": r.case_id, "insurer": r.insurer, "reason_code": r.reason_code,
         "amount_denied": r.amount_denied, "notes": r.notes, "created_at": str(r.created_at)}
        for r in rows
    ]
    # Aggregate across ALL users, anonymised — the registry's whole point.
    all_rows = db.query(RejectionRecord).all()
    aggregate = shield_engine.rejection_stats([
        {"reason_code": r.reason_code, "amount_denied": r.amount_denied} for r in all_rows
    ])
    return {"mine": mine, "aggregate": aggregate, "escalation": shield_engine.escalation_path(
        mine[0]["amount_denied"] if mine else 0
    )}
