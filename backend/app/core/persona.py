"""Saarthi user segmentation — pre-coded scoring formulas, not a black box.

Every family is different, so advice must be different. Users are classified
into one of four personas using transparent weighted formulas over the data
they chose to share (the optional precision profile) plus their live case and
debt state. Each persona changes which SOS rungs get emphasised, which loan
guardrails apply and how insurance advice is framed.

Personas:
- crisis_family          — in a hospital money crisis right now
- genz_first_borrower    — young, early credit life, small-ticket app loans
- gig_variable_earner    — irregular income, thin buffer, high DTI
- salaried_stable        — steady income, manageable debt

ENGINE_VERSION tracks the weight pack so results stay reproducible.
"""
from __future__ import annotations

ENGINE_VERSION = "2026.11"

PERSONA_LABELS = {
    "crisis_family": "Family in hospital crisis",
    "genz_first_borrower": "Gen Z first borrower",
    "gig_variable_earner": "Gig / variable earner",
    "salaried_stable": "Salaried & stable",
}

PERSONA_GUIDANCE = {
    "crisis_family": (
        "Every rupee of the hospital gap is urgent. Saarthi leads with wrongful-deduction "
        "recovery, scheme cover and hospital negotiation before any borrowing."
    ),
    "genz_first_borrower": (
        "Small loans stack quietly. Saarthi watches concurrent-loan count and total cost "
        "first, and treats refinancing as a red flag, not a solution."
    ),
    "gig_variable_earner": (
        "Income arrives unevenly, so EMI safety is judged against your worst month, not "
        "your best. Saarthi keeps buffers visible before suggesting any new EMI."
    ),
    "salaried_stable": (
        "Steady income is your strength. Saarthi focuses on protecting it: challenging "
        "wrong deductions and keeping borrowing to the exact remainder."
    ),
}


def classify(
    profile: dict,
    debt_summary: dict | None = None,
    case_context: dict | None = None,
) -> dict:
    """Score each persona and return the winner with drivers.

    profile: optional precision profile {age, gender, family_members,
             self_income, family_income, income_variable}
    debt_summary: {loan_count, total_outstanding, monthly_emi, dti, has_gadget_loan,
                   has_refinance, avg_loan_size}
    case_context: {has_active_case, entry_mode, gap_amount}
    """
    debt = debt_summary or {}
    case = case_context or {}
    age = int(profile.get("age") or 0)
    self_income = float(profile.get("self_income") or 0)
    family_income = float(profile.get("family_income") or 0)
    family_members = int(profile.get("family_members") or 0)
    income_variable = bool(profile.get("income_variable", False))
    gap = float(case.get("gap_amount") or 0)
    loan_count = int(debt.get("loan_count") or 0)
    dti = float(debt.get("dti") or 0)
    monthly_emi = float(debt.get("monthly_emi") or 0)
    avg_loan = float(debt.get("avg_loan_size") or 0)

    # --- crisis_family: urgency of the live case vs the family's capacity ---
    crisis = 0.0
    drivers: dict[str, list[str]] = {p: [] for p in PERSONA_LABELS}
    if case.get("has_active_case"):
        crisis += 35
        drivers["crisis_family"].append("An active hospital case is open")
    if case.get("entry_mode") in ("at_hospital_now", "underpaid"):
        crisis += 25
        drivers["crisis_family"].append("You are at the hospital or already underpaid")
    if family_income > 0 and gap > 0:
        ratio = gap / max(family_income, 1)
        if ratio >= 2:
            crisis += 30
            drivers["crisis_family"].append(f"The gap is {ratio:.0f}x your monthly family income")
        elif ratio >= 1:
            crisis += 20
            drivers["crisis_family"].append("The gap exceeds one month of family income")
    if family_members >= 4:
        crisis += 10
        drivers["crisis_family"].append("A larger family depends on this money")

    # --- genz_first_borrower: early credit life, small stacked loans ---
    genz = 0.0
    if 0 < age <= 28:
        genz += 40
        drivers["genz_first_borrower"].append(f"Age {age} — early credit life")
    if loan_count >= 2:
        genz += 25
        drivers["genz_first_borrower"].append(f"{loan_count} loans running at once")
    if debt.get("has_gadget_loan"):
        genz += 20
        drivers["genz_first_borrower"].append("A loan for gadgets/electronics is active")
    if 0 < avg_loan <= 25_000:
        genz += 15
        drivers["genz_first_borrower"].append("Small-ticket app-style loans")

    # --- gig_variable_earner: irregular income, thin buffer, heavy EMIs ---
    gig = 0.0
    if income_variable:
        gig += 30
        drivers["gig_variable_earner"].append("Income is irregular / gig-based")
    if 0 < self_income < 30_000:
        gig += 25
        drivers["gig_variable_earner"].append("Personal income is on the lower side")
    if dti >= 0.4:
        gig += 25
        drivers["gig_variable_earner"].append(f"EMIs eat {dti * 100:.0f}% of income")
    elif dti >= 0.25:
        gig += 12
        drivers["gig_variable_earner"].append(f"EMIs take {dti * 100:.0f}% of income")
    if monthly_emi > 0 and family_income > 0 and monthly_emi / family_income >= 0.4:
        gig += 10
        drivers["gig_variable_earner"].append("Household EMI load is heavy")

    # --- salaried_stable: the steady baseline everyone starts from ---
    stable = 20.0  # base prior
    if age > 28 or age == 0:
        stable += 10
    if 0 < dti < 0.25:
        stable += 20
        drivers["salaried_stable"].append("EMIs are a comfortable share of income")
    if not income_variable and self_income >= 30_000:
        stable += 20
        drivers["salaried_stable"].append("Regular monthly income")
    if loan_count <= 1:
        stable += 10

    scores = {
        "crisis_family": crisis,
        "genz_first_borrower": genz,
        "gig_variable_earner": gig,
        "salaried_stable": stable,
    }
    # A live crisis outranks everything else by design.
    if crisis >= 60:
        winner = "crisis_family"
    else:
        winner = max(scores, key=lambda k: scores[k])

    total = sum(scores.values()) or 1.0
    return {
        "engine_version": ENGINE_VERSION,
        "persona": winner,
        "label": PERSONA_LABELS[winner],
        "guidance": PERSONA_GUIDANCE[winner],
        "confidence": round(scores[winner] / total, 3),
        "scores": {k: round(v, 1) for k, v in scores.items()},
        "drivers": drivers[winner],
    }
