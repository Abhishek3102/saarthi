"""Seeds the 3 demo personas. Seeded records use the SAME schema and the SAME
calculation endpoints as a live user — nothing is pre-baked that the engine
cannot recompute. Demo password for all seeded accounts: saarthi-demo
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.db.database import MongoSession

from app.core.privacy import consent_anchor_hash, sha256_hex
from app.core.security import hash_password
from app.db.models import (
    Calculation, Case, ConsentGrant, Document, LoanAndRecovery, PrivacyAuditLog, User, VaultMember,
)
from app.core import rules_engine

DEMO_PASSWORD = "saarthi-demo"

SUNITA_POLICY_TEXT = """SAMPLE POLICY DOCUMENT (for demo)
Niva Bupa Retail Health Policy - Policy No. POL-4471902
Insured: Sunita Sharma | Sum Insured: Rs 5,00,000 | Policy period: till 31-Mar-2027
Page 4, Section 3.2: "Room rent shall be capped at Rs 3,000 per day. Where room rent
exceeds the applicable limit, associated medical charges including surgeon, surgeon's
fee, operation theatre and nursing charges shall be payable proportionately."
Page 5, Section 3.4: "Expenses on medicines, implants, devices and diagnostics shall
not be subject to proportionate deduction on account of room rent."
Page 6: Co-pay: Nil. All initial waiting periods completed.
Contact: claims@niva-sample.example | Phone: 9876543210
"""

SUNITA_BILL_TEXT = """SAMPLE FINAL BILL (for demo)
Citycare Hospital, Mumbai | Patient: Sunita Sharma | UHID: UHID-88213
Room: Single Private Rs 5,000/day x 3 days = Rs 15,000
Surgery, OT and nursing charges: Rs 90,000
Medicines, implants and diagnostics: Rs 55,000
Non-payable items (gloves, cotton, registration): Rs 6,000
GRAND TOTAL: Rs 1,66,000
Insurer approval letter: approved Rs 96,000. Deductions: room rent above limit
Rs 6,000; 40% proportionate deduction on surgery/nursing Rs 36,000; 40%
proportionate deduction on medicines/implants Rs 22,000; non-payables Rs 6,000.
"""

RAMESHWAR_POLICY_TEXT = """SAMPLE CORPORATE POLICY (for demo)
Corporate Group Mediclaim for Rameshwar Rao | Sum Insured: Rs 2,00,000
Co-pay: 20% for senior citizens. Room rent: Rs 5,000/day. Phone: 9812345678
"""

IMRAN_NOTE_TEXT = """SAMPLE HOSPITAL ESTIMATE (for demo)
Lucknow City Hospital | Patient: Imran Khan | Emergency appendectomy
Estimated bill: Rs 85,000. Patient has no private health insurance.
Eligibility check requested for PM-JAY / state health card. Phone: 9898989898
"""


def _doc(case_id: str, doc_type: str, text: str, extracted: dict) -> Document:
    redacted = text
    return Document(
        case_id=case_id, doc_type=doc_type, redacted_text=redacted,
        masked_fields=[{"field_type": "phone", "label": "Phone number", "preview": "987...", "masked_token": "[MASKED_PHONE]"}],
        extracted_json=extracted, doc_sha256=sha256_hex(redacted), sepolia_tx_hash="",
    )


def seed(db: MongoSession) -> None:
    if db.query(User).filter(User.is_seeded.is_(True)).first():
        return

    now = datetime.now(timezone.utc)

    # ------------------------------------------------------------------ Sunita
    rajesh = User(name="Rajesh Sharma", email="rajesh.demo@saarthi.in", phone="+919820000001",
                  preferred_lang="en", role="caregiver", password_hash=hash_password(DEMO_PASSWORD),
                  is_seeded=True)
    db.add(rajesh)
    db.flush()
    db.add(VaultMember(user_id=rajesh.id, member_name="Sunita Sharma", relation="mother", age=58,
        readiness_status="green",
        policies=[{"name": "Niva Retail Health", "sum_insured": 500000, "room_rent_limit_per_day": 3000,
                   "copay_percent": 0, "proportionate_deduction": True, "renewal_date": "2027-03-31",
                   "waiting_periods": []}],
        govt_schemes=[]))
    db.add(VaultMember(user_id=rajesh.id, member_name="Rajesh Sharma", relation="self", age=34,
        readiness_status="green",
        policies=[{"name": "Employer Group Cover", "sum_insured": 300000, "room_rent_limit_per_day": 5000,
                   "copay_percent": 0, "renewal_date": "2027-04-15", "waiting_periods": []}],
        govt_schemes=[]))

    case = Case(user_id=rajesh.id, patient_name="Sunita Sharma", hospital_name="Citycare Hospital, Mumbai",
                diagnosis="Gallbladder surgery (3-day stay)", entry_mode="underpaid", stage="RECOVER",
                timestamps_json={"admission": (now - timedelta(days=6)).isoformat(),
                                 "cashless_req": (now - timedelta(days=6)).isoformat(),
                                 "discharge_req": (now - timedelta(days=3)).isoformat()})
    db.add(case)
    db.flush()

    policy_terms = {"sum_insured": 500000, "room_rent_limit_per_day": 3000, "copay_percent": 0,
                    "proportionate_deduction": True, "waiting_periods": [],
                    "evidence": [{"field": "room_rent_limit_per_day", "page": 4,
                                  "verbatim_snippet": "Room rent shall be capped at Rs 3,000 per day..."}],
                    "insurer_name": "Niva Bupa (sample)", "policy_name": "Retail Health Policy"}
    bill_terms = {"hospital_name": "Citycare Hospital", "room_rent_per_day": 5000, "stay_days": 3,
                  "line_items": [
                      {"category": "room", "description": "Single Private room 5,000/day x 3", "amount": 15000, "quantity": 1, "page": 1},
                      {"category": "surgery", "description": "Surgery, OT and nursing", "amount": 90000, "quantity": 1, "page": 1},
                      {"category": "medicines", "description": "Medicines, implants and diagnostics", "amount": 55000, "quantity": 1, "page": 2},
                      {"category": "non_payable", "description": "Non-payable consumables", "amount": 6000, "quantity": 1, "page": 2}],
                  "deductions": [
                      {"label": "Room rent above limit", "category": "room", "amount": 6000, "insurer_note": "Room rent exceeds Rs 3,000/day limit"},
                      {"label": "Proportionate cut on surgery/nursing", "category": "surgery", "amount": 36000, "insurer_note": "40% proportionate deduction on linked charges"},
                      {"label": "Proportionate cut on medicines/implants", "category": "medicines", "amount": 22000, "insurer_note": "40% proportionate deduction applied"},
                      {"label": "Non-payable items", "category": "non_payable", "amount": 6000, "insurer_note": "Consumables and administrative items"}]}

    d1 = _doc(case.id, "POLICY", SUNITA_POLICY_TEXT, policy_terms)
    d2 = _doc(case.id, "FINAL_BILL", SUNITA_BILL_TEXT, bill_terms)
    db.add_all([d1, d2])

    policy = rules_engine.PolicyTerms(sum_insured=500000, room_rent_limit_per_day=3000)
    lines = [rules_engine.BillLine("room", "Room", 15000), rules_engine.BillLine("surgery", "Surgery/OT/Nursing", 90000),
             rules_engine.BillLine("medicines", "Medicines/Implants/Tests", 55000), rules_engine.BillLine("non_payable", "Non-payables", 6000)]
    est5k = rules_engine.estimate_room_stay(policy, lines, 5000, 3).__dict__
    est3k = rules_engine.estimate_room_stay(policy, lines, 3000, 3).__dict__
    audit = rules_engine.audit_deductions(bill_terms["deductions"], policy, 5000)
    # At discharge the Rs 22,000 dispute is pending, so the ladder funds 70,000
    # from savings (30,000) and a loan for only the 40,000 remainder.
    ladder = rules_engine.build_gap_ladder(family_share=70000, challengeable_amount=0,
                                           savings_available=30000, savings_buffer=0)
    loan = rules_engine.amortize(40000, 18, 12)
    prepay = rules_engine.simulate_prepay(40000, 18, 12, 22000, 2)

    db.add_all([
        Calculation(case_id=case.id, kind="room_estimate", input_json={"room_rent_per_day": 5000, "stay_days": 3}, output_json=est5k),
        Calculation(case_id=case.id, kind="room_estimate", input_json={"room_rent_per_day": 3000, "stay_days": 3}, output_json=est3k),
        Calculation(case_id=case.id, kind="deduction_audit", input_json={"room_rent_per_day": 5000}, output_json=audit),
        Calculation(case_id=case.id, kind="gap_ladder", input_json={"family_share": 70000}, output_json=ladder),
        Calculation(case_id=case.id, kind="loan", input_json={"principal": 40000, "apr": 18, "tenure_months": 12}, output_json=loan),
        Calculation(case_id=case.id, kind="prepay", input_json={"prepay_amount": 22000, "after_emi": 2}, output_json=prepay),
    ])
    db.add(LoanAndRecovery(case_id=case.id, principal=40000, apr=18, tenure_months=12, emi=loan["emi"],
                           total_interest_original=loan["total_interest"], recovery_amount=22000,
                           prepaid_after_emi=2, revised_tenure_months=prepay["revised_tenure_months"],
                           revised_total_interest=prepay["revised_total_interest"],
                           interest_saved=prepay["interest_saved"], status="active"))
    commitment = consent_anchor_hash(SUNITA_POLICY_TEXT, now.isoformat(), ["phone"])
    db.add(PrivacyAuditLog(user_id=rajesh.id, case_id=case.id, action="document_upload:POLICY",
                           fields_shared=["phone"], purpose="estimate-and-checks", consent_timestamp=now,
                           prev_hash="", current_hash=commitment))
    db.add(ConsentGrant(user_id=rajesh.id, purpose="estimate-and-checks", granted=True))

    # -------------------------------------------------------------- Rameshwar
    kavita = User(name="Kavita Rao", email="kavita.demo@saarthi.in", phone="+919810000002",
                  preferred_lang="en", role="caregiver", password_hash=hash_password(DEMO_PASSWORD), is_seeded=True)
    db.add(kavita)
    db.flush()
    db.add(VaultMember(user_id=kavita.id, member_name="Rameshwar Rao", relation="father", age=72,
        readiness_status="amber",
        policies=[{"name": "Corporate Parent Policy", "sum_insured": 200000, "room_rent_limit_per_day": 5000,
                   "copay_percent": 20, "renewal_date": "2026-12-31", "waiting_periods": []}],
        govt_schemes=[{"name": "Ayushman Vay Vandana (70+)", "cover": 500000, "status": "eligible_apply_now"}]))

    case2 = Case(user_id=kavita.id, patient_name="Rameshwar Rao", hospital_name="Apollo, Bengaluru",
                 diagnosis="Cardiac observation (emergency)", entry_mode="at_hospital_now", stage="REDUCE",
                 timestamps_json={"admission": (now - timedelta(hours=30)).isoformat(),
                                  "cashless_req": (now - timedelta(hours=5)).isoformat(),
                                  "discharge_req": (now - timedelta(hours=2, minutes=52)).isoformat()})
    db.add(case2)
    db.flush()
    db.add(_doc(case2.id, "POLICY", RAMESHWAR_POLICY_TEXT,
                {"sum_insured": 200000, "room_rent_limit_per_day": 5000, "copay_percent": 20,
                 "proportionate_deduction": False, "waiting_periods": [], "evidence": []}))

    # ------------------------------------------------------------------ Imran
    imran = User(name="Imran Khan", email="imran.demo@saarthi.in", phone="+919890000003",
                 preferred_lang="hi", role="merchant", password_hash=hash_password(DEMO_PASSWORD), is_seeded=True)
    db.add(imran)
    db.flush()
    db.add(VaultMember(user_id=imran.id, member_name="Imran Khan", relation="self", age=41,
        readiness_status="red", policies=[],
        govt_schemes=[{"name": "PM-JAY", "cover": 500000, "status": "eligible_check_empanelment"}]))

    case3 = Case(user_id=imran.id, patient_name="Imran Khan", hospital_name="Lucknow City Hospital",
                 diagnosis="Emergency appendectomy", entry_mode="at_hospital_now", stage="COVER",
                 timestamps_json={"admission": (now - timedelta(days=1)).isoformat()})
    db.add(case3)
    db.flush()
    db.add(_doc(case3.id, "ESTIMATE", IMRAN_NOTE_TEXT,
                {"hospital_name": "Lucknow City Hospital", "room_rent_per_day": 2000, "stay_days": 2,
                 "line_items": [{"category": "surgery", "description": "Appendectomy package", "amount": 85000, "quantity": 1, "page": 1}],
                 "deductions": []}))
    ladder3 = rules_engine.build_gap_ladder(family_share=85000, govt_scheme_cover=50000,
                                            hospital_discount=15000, savings_available=0, savings_buffer=0)
    db.add(Calculation(case_id=case3.id, kind="gap_ladder", input_json={"family_share": 85000}, output_json=ladder3))

    db.commit()
