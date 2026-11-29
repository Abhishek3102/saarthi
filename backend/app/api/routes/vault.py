"""Family Cover Vault: members, policies, readiness."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from app.db.database import MongoSession

from app.api.deps import get_current_user
from app.db.database import get_db
from app.db.models import User, VaultMember
from app.schemas.schemas import VaultMemberIn

router = APIRouter(prefix="/vault", tags=["vault"])


def _readiness(member: VaultMember) -> dict:
    """Proactive readiness check: green/amber/red with one next action."""
    policies = member.policies or []
    schemes = member.govt_schemes or []
    issues: list[str] = []
    next_action = ""

    if not policies:
        issues.append("No policy on file")
        if member.age >= 70:
            next_action = f"{member.member_name} is {member.age}: eligible for Rs 5,00,000 Ayushman Vay Vandana senior cover. Apply for the card."
        else:
            next_action = "Add a policy or check government scheme eligibility."
    else:
        for p in policies:
            renewal = str(p.get("renewal_date", ""))
            if renewal:
                issues.append(f"Policy renews on {renewal} — set a reminder")
            for wp in p.get("waiting_periods", []) or []:
                issues.append(f"Waiting period for {wp.get('condition', 'condition')} ends {wp.get('ends_on', '?')}")
        copay = max((float(p.get("copay_percent", 0) or 0) for p in policies), default=0)
        if copay > 0:
            issues.append(f"Co-pay of {copay:g}% applies on claims")
        if member.age >= 70 and not schemes:
            next_action = f"{member.member_name} is {member.age}: eligible for Rs 5,00,000 Ayushman Vay Vandana senior cover."
        if not next_action and issues:
            next_action = issues[0]
        if not issues:
            next_action = "All good. Review again at next renewal."

    status_value = "red" if not policies else ("amber" if len(issues) > 1 or copay > 0 else "green")
    return {"status": status_value, "issues": issues, "next_action": next_action}


@router.get("/members")
def list_members(user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    members = db.query(VaultMember).filter(VaultMember.user_id == user.id).all()
    return [
        {
            "id": m.id, "member_name": m.member_name, "relation": m.relation, "age": m.age,
            "policies": m.policies, "govt_schemes": m.govt_schemes, "notes": m.notes,
            "readiness": _readiness(m),
        }
        for m in members
    ]


@router.post("/members", status_code=201)
def add_member(payload: VaultMemberIn, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    member = VaultMember(user_id=user.id, **payload.model_dump())
    db.add(member)
    db.commit()
    db.refresh(member)
    return {"id": member.id, "readiness": _readiness(member)}


@router.delete("/members/{member_id}")
def delete_member(member_id: str, user: User = Depends(get_current_user), db: MongoSession = Depends(get_db)):
    member = db.get(VaultMember, member_id)
    if not member or member.user_id != user.id:
        raise HTTPException(status_code=404, detail="Member not found")
    db.delete(member)
    db.commit()
    return {"ok": True}
