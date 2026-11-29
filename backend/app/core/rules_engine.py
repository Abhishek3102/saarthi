"""Saarthi deterministic rules engine.

Golden rule: AI reads, explains and drafts. THIS module calculates. Every
function here is pure, versioned and unit-tested so the same input always
yields the same rupees. The LLM never performs arithmetic.

Rule pack version: 2026.11 (IRDAI May-2024 cashless/discharge SLAs and the
2020 proportionate-deduction guidance are encoded as explicit flags).
"""
from __future__ import annotations

from dataclasses import dataclass, field

RULES_VERSION = "2026.11"

# Bill line categories that IRDAI 2020 guidance says must NOT be cut
# proportionately when the chosen room exceeds the policy room-rent limit.
PROTECTED_CATEGORIES = {"medicines", "implants", "devices", "diagnostics", "pharmacy"}
# Categories that are never payable by the insurer.
NON_PAYABLE_CATEGORIES = {"non_payable", "consumables_non_medical", "administrative"}
# Categories that DO get the proportionate cut when room rent exceeds the limit.
PROPORTIONATE_CATEGORIES = {"surgery", "surgeon", "ot", "nursing", "consultation", "room"}


@dataclass
class BillLine:
    category: str
    description: str
    amount: float
    quantity: float = 1.0


@dataclass
class PolicyTerms:
    sum_insured: float
    room_rent_limit_per_day: float
    copay_percent: float = 0.0
    proportionate_deduction: bool = True
    icu_limit_per_day: float | None = None
    sub_limits: dict = field(default_factory=dict)


@dataclass
class RoomEstimateResult:
    rules_version: str
    room_rent_per_day: float
    stay_days: int
    total_bill: float
    insurer_pays: float
    family_pays: float
    line_breakdown: list[dict]
    warnings: list[str]
    room_rent_excess_percent: float


def estimate_room_stay(
    policy: PolicyTerms,
    bill_lines: list[BillLine],
    room_rent_per_day: float,
    stay_days: int,
) -> RoomEstimateResult:
    """Compute insurer share and family share for a chosen room.

    Proportionate deduction: when the chosen daily room rent exceeds the
    policy limit, the excess ratio (excess / chosen rent) is applied to
    proportionate-eligible categories only. Protected categories (medicines,
    implants, devices, diagnostics) are paid in full per IRDAI 2020 guidance.
    """
    if room_rent_per_day <= 0 or stay_days <= 0:
        raise ValueError("room_rent_per_day and stay_days must be positive")
    if room_rent_per_day > policy.sum_insured:
        raise ValueError("room rent exceeds sum insured")

    excess_ratio = 0.0
    if policy.proportionate_deduction and room_rent_per_day > policy.room_rent_limit_per_day:
        excess_ratio = round((room_rent_per_day - policy.room_rent_limit_per_day) / room_rent_per_day, 6)

    warnings: list[str] = []
    breakdown: list[dict] = []
    total_bill = 0.0
    insurer_pays = 0.0

    for line in bill_lines:
        category = line.category.strip().lower()
        amount = round(line.amount * line.quantity, 2)
        total_bill += amount
        allowed = amount
        basis = "full"

        if category in NON_PAYABLE_CATEGORIES:
            allowed = 0.0
            basis = "non_payable"
        elif category == "room":
            payable_room = min(room_rent_per_day, policy.room_rent_limit_per_day) * stay_days
            allowed = min(payable_room, amount)
            basis = "room_limit" if room_rent_per_day > policy.room_rent_limit_per_day else "full"
        elif category in PROPORTIONATE_CATEGORIES and excess_ratio > 0:
            allowed = round(amount * (1 - excess_ratio), 2)
            basis = "proportionate"
        elif category in PROTECTED_CATEGORIES and excess_ratio > 0:
            warnings.append(
                f"{category.title()} lines are protected from proportionate deduction "
                "(IRDAI 2020 guidance). If your insurer cuts these, Saarthi flags them as challengeable."
            )

        insurer_pays += allowed
        breakdown.append({
            "category": category,
            "description": line.description,
            "billed": amount,
            "insurer_allowed": allowed,
            "family_pays": round(amount - allowed, 2),
            "basis": basis,
        })

    insurer_pays = round(min(insurer_pays, policy.sum_insured), 2)
    copay = round(insurer_pays * policy.copay_percent / 100, 2)
    insurer_pays_final = round(insurer_pays - copay, 2)
    family_pays = round(total_bill - insurer_pays_final, 2)

    return RoomEstimateResult(
        rules_version=RULES_VERSION,
        room_rent_per_day=room_rent_per_day,
        stay_days=stay_days,
        total_bill=round(total_bill, 2),
        insurer_pays=insurer_pays_final,
        family_pays=family_pays,
        line_breakdown=breakdown,
        warnings=list(dict.fromkeys(warnings)),
        room_rent_excess_percent=round(excess_ratio * 100, 2),
    )


# ---------------------------------------------------------------------------
# Forensic deduction audit
# ---------------------------------------------------------------------------

VALID = "valid"
CLARIFY = "needs_clarification"
CHALLENGE = "challengeable"


def classify_deduction(
    deduction: dict,
    policy: PolicyTerms,
    room_rent_per_day: float,
) -> dict:
    """Classify one insurer deduction as valid / needs_clarification / challengeable.

    Expected deduction dict: {label, category, amount, insurer_note?}
    """
    category = str(deduction.get("category", "")).strip().lower()
    amount = float(deduction.get("amount", 0))
    label = str(deduction.get("label", "Deduction"))
    note = str(deduction.get("insurer_note", ""))

    excess_ratio = 0.0
    if policy.proportionate_deduction and room_rent_per_day > policy.room_rent_limit_per_day:
        excess_ratio = (room_rent_per_day - policy.room_rent_limit_per_day) / room_rent_per_day

    if category in NON_PAYABLE_CATEGORIES:
        verdict, reason = VALID, "Non-payable / non-medical items are excluded under the policy."
    elif category in PROTECTED_CATEGORIES and "proportionate" in note.lower() or (
        category in PROTECTED_CATEGORIES and excess_ratio > 0 and "room" in note.lower()
    ):
        verdict = CHALLENGE
        reason = (
            f"Room-rent proportionate deduction must not apply to {category} "
            "(IRDAI 2020 guidance). This cut is challengeable."
        )
    elif category in PROPORTIONATE_CATEGORIES and excess_ratio > 0:
        verdict = VALID
        reason = (
            f"Room rent ({room_rent_per_day:.0f}/day) exceeds the policy limit "
            f"({policy.room_rent_limit_per_day:.0f}/day); a {excess_ratio * 100:.0f}% "
            "proportionate cut on linked fees is contractually allowed."
        )
    elif not note:
        verdict = CLARIFY
        reason = "No itemisation or clause reference given. Ask the insurer for the breakup."
    else:
        verdict = CLARIFY
        reason = "Deduction reason could not be matched to a policy clause automatically."

    return {
        "label": label,
        "category": category,
        "amount": round(amount, 2),
        "verdict": verdict,
        "reason": reason,
        "rules_version": RULES_VERSION,
    }


def audit_deductions(
    deductions: list[dict],
    policy: PolicyTerms,
    room_rent_per_day: float,
) -> dict:
    classified = [classify_deduction(d, policy, room_rent_per_day) for d in deductions]
    challengeable = sum(d["amount"] for d in classified if d["verdict"] == CHALLENGE)
    valid = sum(d["amount"] for d in classified if d["verdict"] == VALID)
    unclear = sum(d["amount"] for d in classified if d["verdict"] == CLARIFY)
    return {
        "rules_version": RULES_VERSION,
        "deductions": classified,
        "totals": {
            "challengeable": round(challengeable, 2),
            "valid": round(valid, 2),
            "needs_clarification": round(unclear, 2),
        },
    }


# ---------------------------------------------------------------------------
# Gap Ladder — cheapest-first funding. The order is fixed by design; a loan
# is always the last rung and only for the exact unfunded remainder.
# ---------------------------------------------------------------------------

GAP_LADDER_RUNGS = [
    {"rung": 1, "key": "fix_deductions", "label": "Fix wrongful deductions first",
     "why": "Money the insurer wrongly withheld is the cheapest source — it is already yours."},
    {"rung": 2, "key": "other_cover", "label": "Other insurance / top-up / employer cover",
     "why": "Policies already paid for beat any new borrowing."},
    {"rung": 3, "key": "govt_scheme", "label": "Government scheme eligibility",
     "why": "PM-JAY / Ayushman Vay Vandana cover is free if eligible; best used before admission at an empanelled hospital."},
    {"rung": 4, "key": "hospital_negotiation", "label": "Hospital discount or interest-free instalments",
     "why": "Billing desks often settle for less or offer 0% plans; asking costs nothing."},
    {"rung": 5, "key": "savings", "label": "Family savings (keep an emergency buffer)",
     "why": "Your own money, interest-free. Deploy only what you choose, keeping a buffer."},
    {"rung": 6, "key": "borrow", "label": "Borrow only the remainder",
     "why": "Last resort, for the exact unfunded amount, compared on total cost."},
]


def build_gap_ladder(
    family_share: float,
    challengeable_amount: float = 0.0,
    other_cover_available: float = 0.0,
    govt_scheme_cover: float = 0.0,
    hospital_discount: float = 0.0,
    savings_available: float = 0.0,
    savings_buffer: float = 0.0,
) -> dict:
    """Rank funding sources cheapest-first and return the loan-last plan."""
    if family_share < 0:
        raise ValueError("family_share cannot be negative")

    remaining = family_share
    steps: list[dict] = []

    def apply(rung_key: str, label: str, amount: float, note: str) -> None:
        nonlocal remaining
        used = round(min(max(amount, 0.0), remaining), 2)
        steps.append({
            "rung": len(steps) + 1,
            "key": rung_key,
            "label": label,
            "applied": used,
            "available": round(amount, 2),
            "remaining_after": round(remaining - used, 2),
            "note": note,
        })
        remaining = round(remaining - used, 2)

    apply("fix_deductions", GAP_LADDER_RUNGS[0]["label"], challengeable_amount,
          "File the query/appeal; if recovered before payment, the gap shrinks directly.")
    apply("other_cover", GAP_LADDER_RUNGS[1]["label"], other_cover_available,
          "Secondary policy, top-up or employer group cover from the Family Vault.")
    apply("govt_scheme", GAP_LADDER_RUNGS[2]["label"], govt_scheme_cover,
          "Scheme cover is applied only if the hospital is empanelled.")
    apply("hospital_negotiation", GAP_LADDER_RUNGS[3]["label"], hospital_discount,
          "Discount, itemised correction or 0% instalment plan from the billing desk.")
    savings_usable = max(savings_available - savings_buffer, 0.0)
    apply("savings", GAP_LADDER_RUNGS[4]["label"], savings_usable,
          f"Usable savings after keeping an emergency buffer of Rs {savings_buffer:,.0f}.")
    loan_amount = remaining  # what a loan must cover, decided BEFORE the borrow rung
    apply("borrow", GAP_LADDER_RUNGS[5]["label"], remaining,
          "Only the exact unfunded remainder. Compare offers on total cost, not EMI alone.")

    return {
        "rules_version": RULES_VERSION,
        "family_share": round(family_share, 2),
        "steps": steps,
        "unfunded_remainder": round(loan_amount, 2),
        "loan_needed": loan_amount > 0,
    }


# ---------------------------------------------------------------------------
# Loan math — exact amortization. EMI is fixed; prepayment keeps the EMI and
# shortens the tenure, closing with a smaller final instalment.
# ---------------------------------------------------------------------------

def emi(principal: float, annual_rate: float, tenure_months: int) -> float:
    if principal <= 0 or tenure_months <= 0:
        raise ValueError("principal and tenure must be positive")
    if annual_rate < 0:
        raise ValueError("rate cannot be negative")
    r = annual_rate / 100 / 12
    if r == 0:
        return round(principal / tenure_months, 2)
    factor = (1 + r) ** tenure_months
    return round(principal * r * factor / (factor - 1), 2)


def amortize(principal: float, annual_rate: float, tenure_months: int, emi_amount: float | None = None) -> dict:
    """Full schedule. Returns months, total interest and per-month rows."""
    scheduled_emi = emi_amount or emi(principal, annual_rate, tenure_months)
    r = annual_rate / 100 / 12
    balance = principal
    rows: list[dict] = []
    total_interest = 0.0
    month = 0
    while balance > 0.005 and month < 1200:
        month += 1
        interest = round(balance * r, 2)
        principal_part = min(round(scheduled_emi - interest, 2), balance)
        payment = round(interest + principal_part, 2)
        balance = round(balance - principal_part, 2)
        total_interest = round(total_interest + interest, 2)
        rows.append({"month": month, "emi": payment, "interest": interest,
                     "principal": principal_part, "balance_after": max(balance, 0.0)})
    return {
        "rules_version": RULES_VERSION,
        "principal": round(principal, 2),
        "apr": annual_rate,
        "emi": scheduled_emi,
        "tenure_months": month,
        "total_interest": total_interest,
        "total_paid": round(principal + total_interest, 2),
        "schedule": rows,
    }


def simulate_prepay(
    principal: float,
    annual_rate: float,
    tenure_months: int,
    prepay_amount: float,
    after_emi: int,
) -> dict:
    """Prepay a lump sum after N EMIs; EMI stays the same, tenure shrinks."""
    if prepay_amount <= 0:
        raise ValueError("prepay_amount must be positive")
    if after_emi < 0:
        raise ValueError("after_emi cannot be negative")

    base = amortize(principal, annual_rate, tenure_months)
    scheduled_emi = base["emi"]
    r = annual_rate / 100 / 12

    balance = principal
    interest_paid = 0.0
    months_elapsed = 0
    for _ in range(min(after_emi, tenure_months)):
        interest = round(balance * r, 2)
        principal_part = min(round(scheduled_emi - interest, 2), balance)
        balance = round(balance - principal_part, 2)
        interest_paid = round(interest_paid + interest, 2)
        months_elapsed += 1

    prepay_used = round(min(prepay_amount, balance), 2)
    balance = round(balance - prepay_used, 2)

    revised = amortize(balance, annual_rate, tenure_months, scheduled_emi) if balance > 0.005 else {
        "tenure_months": 0, "total_interest": 0.0, "schedule": [],
    }
    revised_interest = round(interest_paid + revised["total_interest"], 2)
    revised_tenure = months_elapsed + revised["tenure_months"]

    return {
        "rules_version": RULES_VERSION,
        "principal": round(principal, 2),
        "apr": annual_rate,
        "emi": scheduled_emi,
        "original_tenure_months": base["tenure_months"],
        "original_total_interest": base["total_interest"],
        "prepay_amount": prepay_used,
        "prepaid_after_emi": months_elapsed,
        "revised_tenure_months": revised_tenure,
        "revised_total_interest": revised_interest,
        "interest_saved": round(base["total_interest"] - revised_interest, 2),
        "revised_schedule": revised["schedule"],
    }


# ---------------------------------------------------------------------------
# Discharge clock — IRDAI May 2024 SLAs
# ---------------------------------------------------------------------------

SLA_RULES = {
    "cashless_request": {"hours": 1, "label": "Cashless pre-authorisation decision",
                         "citation": "IRDAI circular, May 2024: insurers must decide cashless requests within 1 hour."},
    "discharge_request": {"hours": 3, "label": "Discharge approval",
                          "citation": "IRDAI circular, May 2024: discharge must be approved within 3 hours; extra bed charges caused by delay fall on the insurer."},
}


def sla_status(timer_type: str, started_iso: str, now_iso: str | None = None) -> dict:
    from datetime import datetime

    rule = SLA_RULES.get(timer_type)
    if not rule:
        raise ValueError(f"unknown timer type: {timer_type}")
    started = datetime.fromisoformat(started_iso)
    now = datetime.fromisoformat(now_iso) if now_iso else datetime.now(started.tzinfo)
    elapsed_seconds = (now - started).total_seconds()
    limit_seconds = rule["hours"] * 3600
    remaining = limit_seconds - elapsed_seconds
    return {
        "timer_type": timer_type,
        "label": rule["label"],
        "limit_hours": rule["hours"],
        "elapsed_seconds": max(int(elapsed_seconds), 0),
        "remaining_seconds": int(remaining),
        "breached": remaining <= 0,
        "warning_15min": 0 < remaining <= 900,
        "citation": rule["citation"],
        "rules_version": RULES_VERSION,
    }
