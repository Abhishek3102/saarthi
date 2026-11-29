"""Standalone demo seed script for vitthalgund30@gmail.com.

Populates realistic demo data across ALL Saarthi sections:
- Cover Vault (3 family members)
- Case (Active hospital case + Policy, Estimate, Final Bill documents + Room Estimate & Audit calculations)
- Money SOS (1 drafted emergency deposit plan)
- Debt Radar (2 active loans + 1 harassment log)
- Explain Docs (1 multi-document comparison bundle + 1 saved follow-up chat)
- Privacy (Consent grants + Privacy audit logs)

Run from backend/:
    .\.venv\Scripts\python.exe seed_demo_vitthal.py
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.core.privacy import consent_anchor_hash, sha256_hex
from app.core.security import hash_password
from app.db.database import MongoSession, ensure_indexes, mongo_db
from app.db.models import (
    Calculation,
    Case,
    ConsentGrant,
    Document,
    HarassmentLog,
    LoanAndRecovery,
    LoanEntry,
    PrivacyAuditLog,
    RejectionRecord,
    SosPlan,
    User,
    VaultMember,
)
from app.services import gemini_service


def seed_for_user(email: str = "vitthalgund30@gmail.com") -> None:
    ensure_indexes()
    db = MongoSession(mongo_db)

    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            name="Vitthal Gund",
            email=email,
            phone="+91-9820012345",
            preferred_lang="en",
            role="caregiver",
            password_hash=hash_password("Demo@1234"),
            profile_shared=True,
            profile_json={
                "family_income": 85000,
                "self_income": 65000,
                "city": "Mumbai",
                "dependents": 3,
            },
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        print(f"Created user: {user.email} (password: Demo@1234)")
    else:
        print(f"Found existing user: {user.email} (id={user.id})")

    # 1. Cover Vault (3 family members)
    existing_vault = db.query(VaultMember).filter(VaultMember.user_id == user.id).all()
    if not existing_vault:
        db.add(VaultMember(
            user_id=user.id,
            member_name="Sunita Gund (Mother)",
            relation="mother",
            age=58,
            readiness_status="amber",
            policies=[{"insurer": "Star Health", "plan": "Family Health Optima", "sum_insured": 500000, "room_limit": 5000}],
            govt_schemes=["Ayushman Bharat PM-JAY (Eligible)"],
            notes="Room rent capped at Rs 5,000/day; proportionate deduction applies.",
        ))
        db.add(VaultMember(
            user_id=user.id,
            member_name="Vitthal Gund (Self)",
            relation="self",
            age=24,
            readiness_status="green",
            policies=[{"insurer": "HDFC ERGO", "plan": "Optima Secure", "sum_insured": 1000000, "room_limit": "Single Private A/C"}],
            govt_schemes=[],
            notes="2X Secure benefit active, consumables covered.",
        ))
        db.add(VaultMember(
            user_id=user.id,
            member_name="Ramesh Gund (Father)",
            relation="father",
            age=62,
            readiness_status="red",
            policies=[],
            govt_schemes=["MJPJAY Maharashtra"],
            notes="No private retail policy; relying on state scheme & emergency fund.",
        ))
        print("Seeded 3 Cover Vault members.")

    # 2. Active Case + Documents + Calculations + Loan
    now = datetime.now(timezone.utc)
    case = Case(
        user_id=user.id,
        patient_name="Sunita Gund",
        hospital_name="Fortis Hospital, Mulund",
        diagnosis="Laparoscopic Cholecystectomy",
        entry_mode="at_hospital_now",
        stage="COVER",
        status="active",
        timestamps_json={
            "preauth_submitted_at": (now - timedelta(hours=2)).isoformat(),
            "discharge_submitted_at": (now - timedelta(hours=1, minutes=15)).isoformat(),
        },
    )
    db.add(case)
    db.commit()
    db.refresh(case)
    print(f"Created active case: {case.patient_name} @ {case.hospital_name} (id={case.id})")

    # Policy document
    policy_text = "Star Health Family Health Optima. Sum Insured: Rs 5,00,000. Room Rent Limit: Rs 5,000/day. Proportionate deduction applies."
    db.add(Document(
        user_id=user.id,
        case_id=case.id,
        doc_type="POLICY",
        redacted_text=policy_text,
        masked_fields=[{"label": "Policy No", "preview": "P/161118/****"}],
        extracted_json={
            "insurer_name": "Star Health & Allied Insurance",
            "policy_name": "Family Health Optima",
            "sum_insured": 500000,
            "room_rent_limit_per_day": 5000,
            "copay_percent": 0,
            "proportionate_deduction": True,
            "confidence": 0.96,
        },
        doc_sha256=sha256_hex(policy_text),
    ))

    # Final Bill document
    bill_text = "Fortis Hospital Final Bill. Room Rent Deluxe: Rs 7,500/day x 3 = 22,500. Surgery: Rs 85,000. Medicines: Rs 48,000. Consumables: Rs 10,500. Total: Rs 1,66,000."
    db.add(Document(
        user_id=user.id,
        case_id=case.id,
        doc_type="FINAL_BILL",
        redacted_text=bill_text,
        masked_fields=[{"label": "Patient ID", "preview": "IPD-****"}],
        extracted_json={
            "hospital_name": "Fortis Hospital, Mulund",
            "patient_name": "Sunita Gund",
            "room_rent_per_day": 7500,
            "stay_days": 3,
            "line_items": [
                {"category": "room", "description": "Single Deluxe Room (3 days)", "amount": 22500, "quantity": 3, "page": 1},
                {"category": "surgery", "description": "Laparoscopic Cholecystectomy & OT", "amount": 85000, "quantity": 1, "page": 1},
                {"category": "medicines", "description": "Pharmacy & Surgical Medicines", "amount": 48000, "quantity": 1, "page": 2},
                {"category": "non_payable", "description": "Gloves, PPE, Registration & Admin", "amount": 10500, "quantity": 1, "page": 2},
            ],
            "deductions": [
                {"label": "Room rent excess (7500 vs 5000/day)", "category": "room", "amount": 7500, "insurer_note": "Exceeds policy room cap"},
                {"label": "Proportionate cut on surgery (33.3%)", "category": "surgery", "amount": 28333, "insurer_note": "Linked to room rent breach"},
                {"label": "Proportionate cut on medicines (33.3%)", "category": "medicines", "amount": 16000, "insurer_note": "Challengeable under IRDAI rules"},
                {"label": "Non-payable consumables", "category": "non_payable", "amount": 10500, "insurer_note": "Standard exclusions"},
            ],
            "confidence": 0.94,
        },
        doc_sha256=sha256_hex(bill_text),
    ))

    # Room Estimate & Deduction Audit calculations
    db.add(Calculation(
        case_id=case.id,
        kind="room_estimate",
        input_json={"room_rent_per_day": 7500, "room_limit_per_day": 5000, "stay_days": 3, "total_bill": 166000},
        output_json={
            "total_bill": 166000,
            "insurer_pays": 103667,
            "family_pays": 62333,
            "proportionate_penalty": 28333,
        },
    ))
    db.add(Calculation(
        case_id=case.id,
        kind="deduction_audit",
        input_json={"total_billed": 166000, "approved": 103667},
        output_json={
            "challengeable_amount": 16000,
            "uncontested_gap": 46333,
            "recommendation": "Appeal Rs 16,000 medicine deduction under IRDAI Master Circular 2024.",
        },
    ))

    # Case Loan & Recovery simulation
    db.add(LoanAndRecovery(
        case_id=case.id,
        principal=50000,
        apr=14.0,
        tenure_months=12,
        emi=4489,
        total_interest_original=3872,
        recovery_amount=16000,
        prepaid_after_emi=3,
        revised_tenure_months=8,
        revised_total_interest=2410,
        interest_saved=1462,
        status="active",
    ))

    # 3. Money SOS Plan
    db.add(SosPlan(
        user_id=user.id,
        case_id=case.id,
        gap_json={
            "deposit_demanded": 80000,
            "insurer_approved": 35000,
            "liquid_funds": 15000,
            "net_gap": 30000,
        },
        plan_json={
            "steps": [
                {"key": "savings", "title": "Use liquid cash / family savings", "amount": 15000, "cost": 0},
                {"key": "employer_advance", "title": "Request employer salary advance", "amount": 20000, "cost": 0},
                {"key": "bank_od", "title": "Low-cost bank credit line (11.4% APR)", "amount": 10000, "cost": 95},
            ],
            "unfunded_after_plan": 0,
            "loan_needed": True,
        },
        approved_steps=["savings", "employer_advance"],
        status="approved",
    ))

    # 4. Debt Radar (Loans + Harassment Log + Rejection Record)
    existing_loans = db.query(LoanEntry).filter(LoanEntry.user_id == user.id).all()
    if not existing_loans:
        db.add(LoanEntry(
            user_id=user.id,
            lender="QuickCredit NBFC",
            amount=150000,
            apr=28.5,
            tenure_months=24,
            emi=8260,
            purpose="medical",
            is_refinance=False,
            started_at="2026-01-15",
            status="active",
        ))
        db.add(LoanEntry(
            user_id=user.id,
            lender="SBI Xpress Credit",
            amount=100000,
            apr=11.4,
            tenure_months=24,
            emi=4679,
            purpose="medical",
            is_refinance=False,
            started_at="2026-02-01",
            status="active",
        ))
    db.add(HarassmentLog(
        user_id=user.id,
        lender="QuickCredit NBFC",
        happened_on="2026-03-10",
        nature="repeated_calls",
        notes="Called 14 times in one day before 8 AM and threatened to contact workplace.",
    ))
    db.add(RejectionRecord(
        user_id=user.id,
        case_id=case.id,
        insurer="Star Health",
        reason_code="procedural",
        amount_denied=16000,
        notes="Applied proportionate room rent cut on pharmacy/medicine items.",
    ))

    # 5. Explain Docs (1 Multi-Document Comparison Bundle + Saved Chat)
    doc1_analysis = gemini_service._deterministic_explain(policy_text, "1_policy_document.pdf")
    doc2_analysis = gemini_service._deterministic_explain(bill_text, "3_final_bill.pdf")
    bundle_docs = [
        {"doc_id": "demo-pol-1", "label": "1_policy_document.pdf", "analysis": doc1_analysis},
        {"doc_id": "demo-bill-1", "label": "3_final_bill.pdf", "analysis": doc2_analysis},
    ]
    comparison = gemini_service._deterministic_compare(bundle_docs)
    bundle_doc = Document(
        user_id=user.id,
        case_id="",
        doc_type="EXPLAIN_BUNDLE",
        redacted_text="",
        masked_fields=[],
        extracted_json={
            "label": "Comparison: 1_policy_document.pdf, 3_final_bill.pdf",
            "documents": bundle_docs,
            "comparison": comparison,
        },
        doc_sha256=sha256_hex("demo-bundle-vitthal"),
    )
    db.add(bundle_doc)
    db.commit()
    db.refresh(bundle_doc)

    db.add(Calculation(
        case_id=bundle_doc.id,
        kind="explain_chat",
        input_json={"question": "Why did the insurer cut Rs 16,000 on medicines?", "user_id": user.id},
        output_json={
            "answer": "The insurer applied a 33.3% proportionate deduction because the Deluxe room (Rs 7,500/day) exceeded your Rs 5,000/day policy limit. However, under IRDAI guidelines, pharmacy/medicines are exempt from proportionate cuts — you can appeal this Rs 16,000 deduction."
        },
    ))

    # 6. Privacy Consents & Audit Log
    db.add(ConsentGrant(
        user_id=user.id,
        purpose="document_analysis_and_estimates",
        granted=True,
    ))
    prev = "0" * 64
    cur = consent_anchor_hash(policy_text, now.isoformat(), ["insurer_name", "sum_insured"])
    db.add(PrivacyAuditLog(
        user_id=user.id,
        case_id=case.id,
        action="document_upload:POLICY",
        fields_shared=["insurer_name", "sum_insured", "room_rent_limit_per_day"],
        purpose="Hospital expense estimation and deduction audit",
        prev_hash=prev,
        current_hash=cur,
    ))

    db.commit()
    print("All demo data seeded successfully for vitthalgund30@gmail.com!")


if __name__ == "__main__":
    seed_for_user()
