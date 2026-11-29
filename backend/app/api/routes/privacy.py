"""Privacy Control Centre: audit trail, consent, revoke & wipe."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from app.db.database import MongoSession

from app.api.deps import get_current_user
from app.db.database import get_db
from app.db.models import Case, ConsentGrant, Document, PrivacyAuditLog, User
from app.schemas.schemas import ConsentIn
from app.services import gemini_service

router = APIRouter(prefix="/privacy", tags=["privacy"])


@router.get("/logs")
def logs(user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    rows = (
        db.query(PrivacyAuditLog)
        .filter(PrivacyAuditLog.user_id == user.id)
        .order_by(PrivacyAuditLog.consent_timestamp.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "action": r.action,
            "case_id": r.case_id,
            "purpose": r.purpose,
            "fields_shared": r.fields_shared,
            "consent_timestamp": r.consent_timestamp.isoformat(),
            "current_hash": r.current_hash,
            "sepolia_tx_hash": r.sepolia_tx_hash,
        }
        for r in rows
    ]


@router.get("/consents")
def consents(
    user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)
):
    rows = (
        db.query(ConsentGrant)
        .filter(ConsentGrant.user_id == user.id)
        .order_by(ConsentGrant.granted_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "purpose": r.purpose,
            "granted": r.granted,
            "granted_at": r.granted_at.isoformat(),
            "revoked_at": r.revoked_at.isoformat() if r.revoked_at else None,
        }
        for r in rows
    ]


@router.post("/consents")
def set_consent(
    payload: ConsentIn,
    user: User = Depends(get_current_user),
    db: MongoSession = Depends(get_db),
):
    grant = ConsentGrant(
        user_id=user.id, purpose=payload.purpose, granted=payload.granted
    )
    if not payload.granted:
        grant.revoked_at = datetime.now(timezone.utc)
    db.add(grant)
    db.commit()
    return {"ok": True, "purpose": payload.purpose, "granted": payload.granted}


@router.post("/wipe")
def wipe(user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    """Delete-on-request (DPDP): removes all cases, documents and logs."""
    cases = db.query(Case).filter(Case.user_id == user.id).all()
    count = len(cases)
    for case in cases:
        db.delete(case)
    db.query(PrivacyAuditLog).filter(PrivacyAuditLog.user_id == user.id).delete()
    db.query(ConsentGrant).filter(ConsentGrant.user_id == user.id).delete()
    db.commit()
    return {
        "ok": True,
        "deleted_cases": count,
        "note": "All cases, documents and audit logs for this account were deleted.",
    }


@router.get("/ai-calls")
def ai_calls(user: User = Depends(get_current_user)):
    return {
        "gateway_configured": gemini_service.gateway_available(),
        "model": gemini_service.settings.GEMINI_MODEL,
        "policy": "Only redacted text is sent to the model. Amounts are computed by the deterministic rules engine, never by the LLM.",
    }
