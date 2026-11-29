"""Pydantic request/response schemas. All input is validated here."""
from __future__ import annotations

import re
from pydantic import BaseModel, EmailStr, Field, field_validator

PHONE_RE = re.compile(r"^\+?[0-9]{10,15}$")


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(default="", max_length=20)
    password: str = Field(min_length=8, max_length=128)
    preferred_lang: str = Field(default="en", pattern=r"^[a-z]{2}$")
    role: str = Field(default="patient", pattern=r"^(patient|caregiver|merchant)$")

    @field_validator("phone")
    @classmethod
    def phone_valid(cls, v: str) -> str:
        if v and not PHONE_RE.match(v):
            raise ValueError("phone must be 10-15 digits, optionally with +")
        return v


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserOut"


class UserOut(BaseModel):
    id: str
    name: str
    email: EmailStr
    phone: str
    preferred_lang: str
    role: str
    is_seeded: bool
    profile_shared: bool = False

    model_config = {"from_attributes": True}


class ProfileIn(BaseModel):
    """Optional precision profile, collected only after the user says yes."""

    age: int = Field(ge=1, le=120)
    gender: str = Field(pattern=r"^(female|male|other|prefer_not_to_say)$")
    family_members: int = Field(ge=1, le=30)
    self_income: float = Field(ge=0, le=100_000_000)
    family_income: float = Field(ge=0, le=100_000_000)
    income_variable: bool = False


class ProfileDecisionIn(BaseModel):
    """The yes/no gate answer: share the profile now, or skip for now."""

    shared: bool
    profile: ProfileIn | None = None


class VaultMemberIn(BaseModel):
    member_name: str = Field(min_length=1, max_length=120)
    relation: str = Field(default="self", max_length=40)
    age: int = Field(default=0, ge=0, le=120)
    policies: list[dict] = Field(default_factory=list)
    govt_schemes: list[dict] = Field(default_factory=list)
    notes: str = Field(default="", max_length=2000)


class CaseIn(BaseModel):
    patient_name: str = Field(min_length=1, max_length=120)
    hospital_name: str = Field(default="", max_length=160)
    diagnosis: str = Field(default="", max_length=200)
    entry_mode: str = Field(default="planned", pattern=r"^(planned|at_hospital_now|underpaid)$")


class CaseOut(BaseModel):
    id: str
    patient_name: str
    hospital_name: str
    diagnosis: str
    entry_mode: str
    stage: str
    status: str
    timestamps_json: dict

    model_config = {"from_attributes": True}


class DocumentIn(BaseModel):
    doc_type: str = Field(pattern=r"^(POLICY|ESTIMATE|FINAL_BILL|APPROVAL_LETTER)$")
    text: str = Field(min_length=20, max_length=200_000)
    keep_fields: list[str] = Field(default_factory=list)
    user_masked_fields: list[str] = Field(default_factory=list)
    consent_purpose: str = Field(default="estimate-and-checks", max_length=120)


class RoomEstimateIn(BaseModel):
    room_rent_per_day: float = Field(gt=0)
    stay_days: int = Field(ge=1, le=180)
    bill_lines: list[dict] = Field(min_length=1)


class AuditIn(BaseModel):
    deductions: list[dict] = Field(min_length=1)
    room_rent_per_day: float = Field(gt=0)


class GapLadderIn(BaseModel):
    family_share: float = Field(ge=0)
    challengeable_amount: float = Field(default=0, ge=0)
    other_cover_available: float = Field(default=0, ge=0)
    govt_scheme_cover: float = Field(default=0, ge=0)
    hospital_discount: float = Field(default=0, ge=0)
    savings_available: float = Field(default=0, ge=0)
    savings_buffer: float = Field(default=0, ge=0)


class LoanIn(BaseModel):
    principal: float = Field(gt=0, le=10_000_000)
    apr: float = Field(ge=0, le=60)
    tenure_months: int = Field(ge=1, le=120)


class PrepayIn(BaseModel):
    prepay_amount: float = Field(gt=0)
    after_emi: int = Field(ge=0)


class TimerIn(BaseModel):
    timer_type: str = Field(pattern=r"^(cashless_request|discharge_request)$")


class SaathiIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    case_id: str = Field(default="", max_length=64)


class ConsentIn(BaseModel):
    purpose: str = Field(min_length=3, max_length=120)
    granted: bool = True


class RecoverySimulateIn(BaseModel):
    amount: float = Field(gt=0)


TokenResponse.model_rebuild()
