"""MongoDB document models for Saarthi.

The schema mirrors the previous SQL tables one-to-one: every collection keeps
the name and fields of the table it replaced, and every user-owned document
carries a user_id so every query can be scoped to the authenticated owner
(ownership filtering is enforced in the repository layer).

The Field descriptors let route code keep writing `Model.field == value`,
`.is_(...)`, `.asc()` and `.desc()` — they compile to Mongo query/sort specs.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return uuid.uuid4().hex


class Field:
    """Class-level field descriptor compiling to Mongo filter/sort specs."""

    __hash__ = object.__hash__

    def __init__(self, name: str, default=None):
        self.name = name
        self.default = default

    def __eq__(self, other):
        return {self.name: other}

    def __ne__(self, other):
        return {self.name: {"$ne": other}}

    def is_(self, other):
        return {self.name: other}

    def in_(self, values):
        return {self.name: {"$in": list(values)}}

    def asc(self):
        return [(self.name, 1)]

    def desc(self):
        return [(self.name, -1)]


class Doc:
    """Base document: same fields and defaults as the SQL table it replaced."""

    collection: str = ""
    FIELDS: dict[str, object] = {}

    def __init_subclass__(cls, **kwargs):
        super().__init_subclass__(**kwargs)
        # Expose every field as a class-level Field descriptor so route code
        # can write `Model.field == value` / `.desc()` like with SQLAlchemy.
        # Instance attributes shadow these, so document instances keep values.
        for field_name, default in cls.FIELDS.items():
            mongo_key = "_id" if field_name == "id" else field_name
            setattr(cls, field_name, Field(mongo_key, default))

    def __init__(self, **kwargs):
        for name, default in self.FIELDS.items():
            if name in kwargs:
                value = kwargs.pop(name)
            else:
                value = default() if callable(default) else default
            setattr(self, name, value)
        for key, value in kwargs.items():
            setattr(self, key, value)

    def to_doc(self) -> dict:
        doc = {name: getattr(self, name) for name in self.FIELDS}
        doc["_id"] = doc.pop("id")
        return doc

    @classmethod
    def from_doc(cls, doc: dict):
        obj = cls.__new__(cls)
        for name in cls.FIELDS:
            value = doc["_id"] if name == "id" else doc.get(name)
            if isinstance(value, datetime) and value.tzinfo is None:
                # BSON dates are naive UTC; restore the tz-aware shape the
                # SQL models exposed (routes call .isoformat() on them).
                value = value.replace(tzinfo=timezone.utc)
            setattr(obj, name, value)
        return obj


class User(Doc):
    collection = "users"

    FIELDS = {
        "id": new_id,
        "name": "",
        "email": "",
        "phone": "",
        "preferred_lang": "en",
        "role": "patient",  # patient | caregiver | merchant
        "password_hash": "",
        "is_seeded": False,
        # Optional "precision profile": only filled when the user consents at
        # the polite yes/no gate. Powers persona segmentation and suggestions.
        "profile_shared": False,
        "profile_json": dict,
        "created_at": utcnow,
    }


class VaultMember(Doc):
    collection = "vault_members"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "member_name": "",
        "relation": "self",
        "age": 0,
        "readiness_status": "amber",  # green | amber | red
        "policies": list,
        "govt_schemes": list,
        "notes": "",
    }


class Case(Doc):
    collection = "cases"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "patient_name": "",
        "hospital_name": "",
        "diagnosis": "",
        "entry_mode": "planned",  # planned | at_hospital_now | underpaid
        "stage": "KNOW",  # READY|KNOW|REDUCE|COVER|RECOVER
        "status": "active",
        "timestamps_json": dict,
        "created_at": utcnow,
    }


class Document(Doc):
    collection = "documents"

    FIELDS = {
        "id": new_id,
        "user_id": "",   # owner; set for EXPLAIN docs, derived from case for others
        "case_id": "",
        "doc_type": "",  # POLICY | ESTIMATE | FINAL_BILL | APPROVAL_LETTER | EXPLAIN
        "raw_file_url": "",
        "redacted_text": "",
        "masked_fields": list,
        "extracted_json": dict,
        "doc_sha256": "",
        "sepolia_tx_hash": "",
        "created_at": utcnow,
    }


class Calculation(Doc):
    collection = "calculations"

    FIELDS = {
        "id": new_id,
        "case_id": "",
        "kind": "",  # room_estimate | deduction_audit | gap_ladder | loan | prepay
        "input_json": dict,
        "output_json": dict,
        "created_at": utcnow,
    }


class LoanAndRecovery(Doc):
    collection = "loans_and_recovery"

    FIELDS = {
        "id": new_id,
        "case_id": "",
        "principal": 0,
        "apr": 0,
        "tenure_months": 0,
        "emi": 0,
        "total_interest_original": 0,
        "recovery_amount": 0,
        "prepaid_after_emi": 0,
        "revised_tenure_months": 0,
        "revised_total_interest": 0,
        "interest_saved": 0,
        "status": "active",  # active | prepaid | closed
    }


class LoanEntry(Doc):
    """One active borrowing (app, bank, card EMI...) in the Debt Safety Radar."""

    collection = "loan_entries"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "lender": "",
        "amount": 0,
        "apr": 0,
        "tenure_months": 0,
        "emi": 0,
        "purpose": "other",
        # gadget | medical | education | repay_loan | consumption | other
        "is_refinance": False,
        "started_at": "",
        "status": "active",  # active | closed
        "created_at": utcnow,
    }


class RejectionRecord(Doc):
    """Saarthi's own rejection-reason registry — the data IRDAI does not publish."""

    collection = "rejection_records"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "case_id": "",
        "insurer": "",
        "reason_code": "other",
        # non_disclosure | exclusion | procedural | document_discrepancy | network | other
        "amount_denied": 0,
        "notes": "",
        "created_at": utcnow,
    }


class HarassmentLog(Doc):
    """Recovery-harassment diary: evidence for RBI Digital Lending Directions 2025 grievances."""

    collection = "harassment_logs"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "lender": "",
        "happened_on": "",
        "nature": "repeated_calls",
        # repeated_calls | threats | abuse | contacts_family | public_shaming | other
        "notes": "",
        "created_at": utcnow,
    }


class SosPlan(Doc):
    """A Money SOS assessment: the money gap, the ranked plan and what the user approved."""

    collection = "sos_plans"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "case_id": "",
        "gap_json": dict,
        "plan_json": dict,
        "approved_steps": list,
        "status": "drafted",  # drafted | approved | executed
        "created_at": utcnow,
    }


class PrivacyAuditLog(Doc):
    collection = "privacy_audit_logs"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "case_id": "",
        "action": "",
        "fields_shared": list,
        "purpose": "",
        "consent_timestamp": utcnow,
        "prev_hash": "",
        "current_hash": "",
        "sepolia_tx_hash": "",
    }


class ConsentGrant(Doc):
    collection = "consent_grants"

    FIELDS = {
        "id": new_id,
        "user_id": "",
        "purpose": "",
        "granted": True,
        "granted_at": utcnow,
        "revoked_at": None,
    }
