"""SQLAlchemy models for Raahat.

Every user-owned table carries a user_id so every query can be scoped to the
authenticated owner (there is no row-level security in SQLite, so ownership
filtering is enforced in the repository layer).
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    phone: Mapped[str] = mapped_column(String(20), default="")
    preferred_lang: Mapped[str] = mapped_column(String(10), default="en")
    role: Mapped[str] = mapped_column(String(20), default="patient")  # patient | caregiver | merchant
    password_hash: Mapped[str] = mapped_column(String(200))
    is_seeded: Mapped[bool] = mapped_column(Boolean, default=False)
    # Optional "precision profile": only filled when the user consents at the
    # polite yes/no gate. Powers persona segmentation and precise suggestions.
    profile_shared: Mapped[bool] = mapped_column(Boolean, default=False)
    profile_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    members: Mapped[list["VaultMember"]] = relationship(back_populates="owner", cascade="all, delete-orphan")
    cases: Mapped[list["Case"]] = relationship(back_populates="owner", cascade="all, delete-orphan")


class VaultMember(Base):
    __tablename__ = "vault_members"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    member_name: Mapped[str] = mapped_column(String(120))
    relation: Mapped[str] = mapped_column(String(40), default="self")
    age: Mapped[int] = mapped_column(Integer, default=0)
    readiness_status: Mapped[str] = mapped_column(String(10), default="amber")  # green | amber | red
    policies: Mapped[list] = mapped_column(JSON, default=list)
    govt_schemes: Mapped[list] = mapped_column(JSON, default=list)
    notes: Mapped[str] = mapped_column(Text, default="")

    owner: Mapped[User] = relationship(back_populates="members")


class Case(Base):
    __tablename__ = "cases"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    patient_name: Mapped[str] = mapped_column(String(120))
    hospital_name: Mapped[str] = mapped_column(String(160), default="")
    diagnosis: Mapped[str] = mapped_column(String(200), default="")
    entry_mode: Mapped[str] = mapped_column(String(30), default="planned")  # planned | at_hospital_now | underpaid
    stage: Mapped[str] = mapped_column(String(20), default="KNOW")  # READY|KNOW|REDUCE|COVER|RECOVER
    status: Mapped[str] = mapped_column(String(20), default="active")
    timestamps_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    owner: Mapped[User] = relationship(back_populates="cases")
    documents: Mapped[list["Document"]] = relationship(back_populates="case", cascade="all, delete-orphan")
    calculations: Mapped[list["Calculation"]] = relationship(back_populates="case", cascade="all, delete-orphan")
    loan: Mapped["LoanAndRecovery | None"] = relationship(back_populates="case", uselist=False, cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(32), ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    doc_type: Mapped[str] = mapped_column(String(30))  # POLICY | ESTIMATE | FINAL_BILL | APPROVAL_LETTER
    raw_file_url: Mapped[str] = mapped_column(String(400), default="")
    redacted_text: Mapped[str] = mapped_column(Text, default="")
    masked_fields: Mapped[list] = mapped_column(JSON, default=list)
    extracted_json: Mapped[dict] = mapped_column(JSON, default=dict)
    doc_sha256: Mapped[str] = mapped_column(String(64), default="")
    sepolia_tx_hash: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    case: Mapped[Case] = relationship(back_populates="documents")


class Calculation(Base):
    __tablename__ = "calculations"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(32), ForeignKey("cases.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30))  # room_estimate | deduction_audit | gap_ladder | loan | prepay
    input_json: Mapped[dict] = mapped_column(JSON, default=dict)
    output_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    case: Mapped[Case] = relationship(back_populates="calculations")


class LoanAndRecovery(Base):
    __tablename__ = "loans_and_recovery"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(32), ForeignKey("cases.id", ondelete="CASCADE"), unique=True)
    principal: Mapped[float] = mapped_column(Float, default=0)
    apr: Mapped[float] = mapped_column(Float, default=0)
    tenure_months: Mapped[int] = mapped_column(Integer, default=0)
    emi: Mapped[float] = mapped_column(Float, default=0)
    total_interest_original: Mapped[float] = mapped_column(Float, default=0)
    recovery_amount: Mapped[float] = mapped_column(Float, default=0)
    prepaid_after_emi: Mapped[int] = mapped_column(Integer, default=0)
    revised_tenure_months: Mapped[int] = mapped_column(Integer, default=0)
    revised_total_interest: Mapped[float] = mapped_column(Float, default=0)
    interest_saved: Mapped[float] = mapped_column(Float, default=0)
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | prepaid | closed

    case: Mapped[Case] = relationship(back_populates="loan")


class LoanEntry(Base):
    """One active borrowing (app, bank, card EMI...) in the Debt Safety Radar."""

    __tablename__ = "loan_entries"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lender: Mapped[str] = mapped_column(String(120), default="")
    amount: Mapped[float] = mapped_column(Float, default=0)
    apr: Mapped[float] = mapped_column(Float, default=0)
    tenure_months: Mapped[int] = mapped_column(Integer, default=0)
    emi: Mapped[float] = mapped_column(Float, default=0)
    purpose: Mapped[str] = mapped_column(String(40), default="other")
    # gadget | medical | education | repay_loan | consumption | other
    is_refinance: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[str] = mapped_column(String(20), default="")
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | closed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RejectionRecord(Base):
    """Raahat's own rejection-reason registry — the data IRDAI does not publish."""

    __tablename__ = "rejection_records"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    case_id: Mapped[str] = mapped_column(String(32), default="")
    insurer: Mapped[str] = mapped_column(String(120), default="")
    reason_code: Mapped[str] = mapped_column(String(40), default="other")
    # non_disclosure | exclusion | procedural | document_discrepancy | network | other
    amount_denied: Mapped[float] = mapped_column(Float, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class HarassmentLog(Base):
    """Recovery-harassment diary: evidence for RBI Digital Lending Directions 2025 grievances."""

    __tablename__ = "harassment_logs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lender: Mapped[str] = mapped_column(String(120), default="")
    happened_on: Mapped[str] = mapped_column(String(20), default="")
    nature: Mapped[str] = mapped_column(String(40), default="repeated_calls")
    # repeated_calls | threats | abuse | contacts_family | public_shaming | other
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SosPlan(Base):
    """A Money SOS assessment: the money gap, the ranked plan and what the user approved."""

    __tablename__ = "sos_plans"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    case_id: Mapped[str] = mapped_column(String(32), default="")
    gap_json: Mapped[dict] = mapped_column(JSON, default=dict)
    plan_json: Mapped[dict] = mapped_column(JSON, default=dict)
    approved_steps: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(20), default="drafted")  # drafted | approved | executed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PrivacyAuditLog(Base):
    __tablename__ = "privacy_audit_logs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    case_id: Mapped[str] = mapped_column(String(32), default="")
    action: Mapped[str] = mapped_column(String(60))
    fields_shared: Mapped[list] = mapped_column(JSON, default=list)
    purpose: Mapped[str] = mapped_column(String(200), default="")
    consent_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    prev_hash: Mapped[str] = mapped_column(String(64), default="")
    current_hash: Mapped[str] = mapped_column(String(64), default="")
    sepolia_tx_hash: Mapped[str] = mapped_column(String(80), default="")


class ConsentGrant(Base):
    __tablename__ = "consent_grants"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(120))
    granted: Mapped[bool] = mapped_column(Boolean, default=True)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
