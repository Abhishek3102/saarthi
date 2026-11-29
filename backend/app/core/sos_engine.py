"""Money SOS — the one-button financial emergency assistant.

Scene: it is 11:40 PM. A father is in the ICU and the hospital desk is
demanding an Rs 80,000 deposit. Money SOS reads the policy and the bill,
computes the REAL money gap in rupees, ranks every option cheapest-first and
executes only the steps the user approves. Every approval is recorded as a
consent grant.

This is the upgrade of the one-button emergency pattern: the gap is computed
by the deterministic rules engine (never an LLM), the ladder is persona-aware,
and each rung carries a concrete executable action — not just advice.
"""
from __future__ import annotations

from app.core.rules_engine import RULES_VERSION, amortize

SOS_VERSION = "2026.11"

# Government / charitable relief options encoded with real eligibility logic.
SCHEMES = [
    {
        "key": "pm_jay",
        "label": "PM-JAY / Ayushman Bharat",
        "cover": 500_000,
        "eligibility": "Low-income families (SECC criteria) or age 70+ (Vay Vandana).",
        "action": "Check e-KYC on pmjay.gov.in or at the hospital's Ayushman desk; only empanelled hospitals accept it.",
    },
    {
        "key": "cm_relief_fund",
        "label": "CM / PM Relief Fund",
        "cover": 50_000,
        "eligibility": "Major medical hardship; application with estimate and ID proofs.",
        "action": "Apply online at the state CM relief portal; attach the hospital estimate.",
    },
    {
        "key": "rksm_ropd",
        "label": "Rashtriya Arogya Nidana (ROPD)",
        "cover": 200_000,
        "eligibility": "Families below poverty line facing catastrophic illness.",
        "action": "The hospital's medical social worker can file the RAN case for you.",
    },
    {
        "key": "employer_eca",
        "label": "Employer advance / welfare fund",
        "cover": 100_000,
        "eligibility": "Salaried or gig workers with a welfare board.",
        "action": "HR medical advance or welfare-board assistance is interest-free — ask today.",
    },
]

# Borrowing options compared on TOTAL cost, never EMI alone.
LOAN_OFFERS = [
    {"key": "family_zero", "label": "Interest-free family/friend loan", "apr": 0.0, "processing": 0.0},
    {"key": "bank_personal", "label": "Bank personal loan", "apr": 14.0, "processing": 0.02},
    {"key": "nbtl_digital", "label": "Digital lending app", "apr": 28.0, "processing": 0.05},
]


def compute_gap(
    deposit_demanded: float,
    insurer_approved: float,
    family_share_estimate: float,
    liquid_funds: float,
) -> dict:
    """The real money gap, in rupees, right now.

    gap = max(deposit_demanded, family_share_estimate) - insurer_approved - liquid_funds
    The deposit demanded and the engine's family-share estimate are cross-checked;
    the larger governs so the family is never under-prepared.
    """
    if deposit_demanded < 0 or family_share_estimate < 0:
        raise ValueError("amounts cannot be negative")
    need = max(deposit_demanded, family_share_estimate)
    covered = insurer_approved + max(liquid_funds, 0.0)
    gap = round(max(need - covered, 0.0), 2)
    return {
        "sos_version": SOS_VERSION,
        "rules_version": RULES_VERSION,
        "deposit_demanded": round(deposit_demanded, 2),
        "family_share_estimate": round(family_share_estimate, 2),
        "governing_need": round(need, 2),
        "insurer_approved": round(insurer_approved, 2),
        "liquid_funds": round(liquid_funds, 2),
        "gap": gap,
        "gap_severity": "critical" if gap > 0 else "clear",
    }


def rank_schemes(gap: float, persona: str, family_income: float) -> list[dict]:
    """Scheme options ranked by how much of the gap they can close for THIS user."""
    ranked = []
    for scheme in SCHEMES:
        fit = 0.0
        if scheme["key"] == "pm_jay" and (family_income > 0 and family_income < 25_000 * 12 / 12 * 12 or persona in ("crisis_family", "gig_variable_earner")):
            fit = 0.9 if family_income < 300_000 else 0.5
        if scheme["key"] == "cm_relief_fund":
            fit = 0.6 if gap > 50_000 else 0.3
        if scheme["key"] == "rksm_ropd" and family_income < 240_000:
            fit = 0.7
        if scheme["key"] == "employer_eca" and persona in ("salaried_stable", "gig_variable_earner"):
            fit = 0.8
        ranked.append({**scheme, "potential_cover": min(scheme["cover"], gap), "fit": round(fit, 2)})
    return sorted(ranked, key=lambda s: (-s["fit"], -s["potential_cover"]))


def compare_loan_offers(amount: float, tenure_months: int) -> list[dict]:
    """Total-cost comparison of borrowing options for the exact remainder."""
    offers = []
    for offer in LOAN_OFFERS:
        processing = round(amount * offer["processing"], 2)
        schedule = amortize(amount, offer["apr"], tenure_months)
        offers.append({
            **offer,
            "processing_fee": processing,
            "emi": schedule["emi"],
            "total_interest": schedule["total_interest"],
            "total_cost": round(schedule["total_interest"] + processing, 2),
            "net_received": round(amount - processing, 2),
        })
    return sorted(offers, key=lambda o: o["total_cost"])


def build_sos_plan(
    gap: dict,
    persona: str,
    family_income: float,
    challengeable_amount: float = 0.0,
    other_cover_available: float = 0.0,
    savings_available: float = 0.0,
    savings_buffer: float = 0.0,
    loan_tenure_months: int = 12,
) -> dict:
    """The ranked, consent-gated plan. Loan is always last and exact."""
    remaining = gap["gap"]
    steps: list[dict] = []

    def step(key: str, title: str, detail: str, potential: float, kind: str, action: str) -> None:
        nonlocal remaining
        used = round(min(max(potential, 0.0), remaining), 2)
        steps.append({
            "step": len(steps) + 1,
            "key": key,
            "title": title,
            "detail": detail,
            "potential": round(potential, 2),
            "applied_if_approved": used,
            "remaining_after": round(remaining - used, 2),
            "kind": kind,  # recover | scheme | negotiate | savings | insurance | borrow
            "action": action,
            "consent_required": True,
        })
        remaining = round(remaining - used, 2)

    if challengeable_amount > 0:
        step("fix_deductions", "Challenge wrongful deductions",
             f"Rs {challengeable_amount:,.0f} of cuts look challengeable under IRDAI 2020 guidance.",
             challengeable_amount, "recover",
             "Generate the deduction query letter and send it to the insurer's grievance desk tonight.")
    if other_cover_available > 0:
        step("other_cover", "Activate other cover",
             "A second policy, top-up or employer group cover can absorb part of the bill.",
             other_cover_available, "insurance",
             "List the other covers from your Family Vault and call their cashless helpdesks now.")
    for scheme in rank_schemes(remaining, persona, family_income)[:1]:
        if scheme["fit"] >= 0.5 and remaining > 0:
            # Scheme approval is never certain, so only the fit-weighted
            # expected value reduces the gap; the loan rung stays exact.
            expected = round(scheme["potential_cover"] * scheme["fit"], 2)
            step(f"scheme_{scheme['key']}", scheme["label"],
                 f"{scheme['eligibility']} (approval uncertain — plan assumes {scheme['fit'] * 100:.0f}% of it lands.)",
                 expected, "scheme", scheme["action"])
    if remaining > 0:
        step("hospital_negotiation", "Negotiate at the billing desk",
             "Discounts, itemisation corrections and 0% instalment plans are common — asking is free.",
             round(remaining * 0.15, 2), "negotiate",
             "Use the generated negotiation script; ask for an itemised bill before paying.")
    if remaining > 0 and savings_available > savings_buffer:
        usable = savings_available - savings_buffer
        step("savings", "Use family savings (keep a buffer)",
             f"Rs {usable:,.0f} is usable while keeping an emergency buffer of Rs {savings_buffer:,.0f}.",
             usable, "savings", "Decide exactly how much to deploy; the buffer stays untouched.")
    if remaining > 0:
        offers = compare_loan_offers(remaining, loan_tenure_months)
        best = offers[0]
        step("borrow", f"Borrow only the remainder — {best['label']}",
             f"Rs {remaining:,.0f} at {best['apr']:.0f}% for {loan_tenure_months} months costs Rs "
             f"{best['total_cost']:,.0f} in interest+fees. Cheaper than app loans by Rs "
             f"{offers[-1]['total_cost'] - best['total_cost']:,.0f}.",
             remaining, "borrow",
             "Approve to lock this amount and tenure; Saarthi drafts the comparison sheet.")

    return {
        "sos_version": SOS_VERSION,
        "persona": persona,
        "gap": gap,
        "steps": steps,
        "unfunded_after_plan": remaining,
        "loan_needed": any(s["kind"] == "borrow" for s in steps),
    }
