"""Rules engine tests verifying Sunita's exact blueprint numbers."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core import rules_engine
from app.core.rules_engine import BillLine, PolicyTerms

POLICY = PolicyTerms(sum_insured=500000, room_rent_limit_per_day=3000, copay_percent=0)

LINES = [
    BillLine("room", "Room", 15000),
    BillLine("surgery", "Surgery/OT/Nursing", 90000),
    BillLine("medicines", "Medicines/Implants/Tests", 55000),
    BillLine("non_payable", "Non-payables", 6000),
]


def test_sunita_5000_room():
    r = rules_engine.estimate_room_stay(POLICY, LINES, 5000, 3)
    assert r.total_bill == 166000
    # Insurer should pay 1,18,000: 54,000 surgery (after 40% cut) + 55,000 protected + 9,000 room
    assert r.insurer_pays == 118000
    assert r.family_pays == 48000
    assert r.room_rent_excess_percent == 40.0


def test_sunita_3000_room():
    # With the in-limit room the room line itself is 3,000 x 3 = 9,000 (bill 1,60,000)
    lines_3k = [BillLine("room", "Room", 9000)] + LINES[1:]
    r = rules_engine.estimate_room_stay(POLICY, lines_3k, 3000, 3)
    assert r.total_bill == 160000
    # Insurer pays 90,000 + 55,000 + 9,000 = 1,54,000
    assert r.insurer_pays == 154000
    assert r.family_pays == 6000


def test_protected_categories_not_cut():
    r = rules_engine.estimate_room_stay(POLICY, LINES, 5000, 3)
    med = next(l for l in r.line_breakdown if l["category"] == "medicines")
    assert med["insurer_allowed"] == 55000 and med["basis"] == "full"
    surg = next(l for l in r.line_breakdown if l["category"] == "surgery")
    assert surg["insurer_allowed"] == 54000 and surg["basis"] == "proportionate"


def test_wrongful_deduction_flagged():
    deductions = [
        {"label": "Medicines cut", "category": "medicines", "amount": 22000,
         "insurer_note": "40% proportionate deduction applied"},
        {"label": "Surgery cut", "category": "surgery", "amount": 36000,
         "insurer_note": "40% proportionate deduction on linked charges"},
        {"label": "Non-payables", "category": "non_payable", "amount": 6000,
         "insurer_note": "Consumables"},
    ]
    result = rules_engine.audit_deductions(deductions, POLICY, 5000)
    assert result["totals"]["challengeable"] == 22000
    assert result["totals"]["valid"] == 42000
    verdicts = {d["label"]: d["verdict"] for d in result["deductions"]}
    assert verdicts["Medicines cut"] == "challengeable"
    assert verdicts["Surgery cut"] == "valid"
    assert verdicts["Non-payables"] == "valid"


def test_gap_ladder_loan_last():
    # At discharge the Rs 22,000 dispute is still pending, so it cannot fund the gap
    result = rules_engine.build_gap_ladder(
        family_share=70000, challengeable_amount=0,
        savings_available=30000, savings_buffer=0,
    )
    keys = [s["key"] for s in result["steps"]]
    assert keys == ["fix_deductions", "other_cover", "govt_scheme", "hospital_negotiation", "savings", "borrow"]
    assert result["steps"][-1]["applied"] == 40000  # borrow only the remainder
    assert result["unfunded_remainder"] == 40000
    assert result["loan_needed"] is True


def test_loan_emi_and_interest():
    schedule = rules_engine.amortize(40000, 18, 12)
    assert schedule["emi"] == 3667.19 or abs(schedule["emi"] - 3667.2) < 0.05
    assert abs(schedule["total_interest"] - 4006) < 5
    assert schedule["tenure_months"] == 12


def test_prepay_savings():
    result = rules_engine.simulate_prepay(40000, 18, 12, 22000, 2)
    assert result["revised_tenure_months"] == 6
    assert abs(result["revised_total_interest"] - 1546) < 5
    assert abs(result["interest_saved"] - 2460) < 10


def test_sla_clock():
    from datetime import datetime, timedelta, timezone
    start = datetime.now(timezone.utc) - timedelta(hours=2, minutes=52)
    status = rules_engine.sla_status("discharge_request", start.isoformat())
    assert status["limit_hours"] == 3
    assert not status["breached"]
    assert status["warning_15min"] is True
    breached = rules_engine.sla_status("discharge_request",
                                       (datetime.now(timezone.utc) - timedelta(hours=4)).isoformat())
    assert breached["breached"]


def test_determinism():
    a = rules_engine.estimate_room_stay(POLICY, LINES, 5000, 3)
    b = rules_engine.estimate_room_stay(POLICY, LINES, 5000, 3)
    assert a.__dict__ == b.__dict__
