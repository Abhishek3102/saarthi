"""Sample-document fallback extraction (the blueprint's network-failure safety net).

Used only when the AI Gateway is unreachable or no key is configured. The API
response always labels which mode produced the extraction.
"""
from __future__ import annotations


def fallback_extraction(doc_type: str) -> dict:
    if doc_type == "POLICY":
        return {
            "sum_insured": 500000,
            "room_rent_limit_per_day": 3000,
            "icu_limit_per_day": None,
            "copay_percent": 0,
            "proportionate_deduction": True,
            "waiting_periods": [],
            "sub_limits": [],
            "insurer_name": "Sample Insurer",
            "policy_name": "Sample Retail Health Policy",
            "evidence": [
                {"field": "room_rent_limit_per_day", "page": 4,
                 "verbatim_snippet": "Room rent capped at Rs 3,000 per day; associated charges linked proportionately."},
                {"field": "proportionate_deduction", "page": 4,
                 "verbatim_snippet": "If room rent exceeds the limit, associated medical charges shall be payable proportionately."},
            ],
            "confidence": 0.0,
            "_note": "Sample fallback extraction (AI Gateway unavailable). Confirm fields manually.",
        }
    return {
        "hospital_name": "Sample Hospital",
        "patient_name": None,
        "room_rent_per_day": 5000,
        "stay_days": 3,
        "line_items": [
            {"category": "room", "description": "Private room charges", "amount": 15000, "quantity": 1, "page": 1},
            {"category": "surgery", "description": "Surgery, OT and nursing", "amount": 90000, "quantity": 1, "page": 1},
            {"category": "medicines", "description": "Medicines, implants and tests", "amount": 55000, "quantity": 1, "page": 2},
            {"category": "non_payable", "description": "Non-payable items (gloves, cotton, registration)", "amount": 6000, "quantity": 1, "page": 2},
        ],
        "deductions": [
            {"label": "Room rent above limit", "category": "room", "amount": 6000,
             "insurer_note": "Room rent Rs 5,000/day exceeds policy limit Rs 3,000/day"},
            {"label": "Proportionate cut on surgery/nursing", "category": "surgery", "amount": 36000,
             "insurer_note": "40% proportionate deduction on linked charges"},
            {"label": "Proportionate cut on medicines/implants", "category": "medicines", "amount": 22000,
             "insurer_note": "40% proportionate deduction applied"},
            {"label": "Non-payable items", "category": "non_payable", "amount": 6000,
             "insurer_note": "Consumables and administrative items"},
        ],
        "confidence": 0.0,
        "_note": "Sample fallback extraction (AI Gateway unavailable).",
    }
