"""Debt Safety Radar — guardrails for the digital-loan debt trap.

The evidence this answers (2026 reporting):
- Gen Z is ~41% of first-time borrowers; ~46% borrow for gadgets (Business Today).
- Equifax: 31% of Gen Z borrowers already hold 2+ active credit accounts at
  their FIRST origination; delinquency rises with the number of loans.
- Moneylife Foundation (July 2026, 110 apps): no effective limit on concurrent
  digital loans and no ceiling on cost; average digital loan ~Rs 16,238.
- Serial refinancing — a second app's loan servicing the first — is central
  to the model (ThePrint).
- After a missed EMI: repeated calls, threats, stress (Business Today).
- RBI Digital Lending Directions 2025: Key Facts Statement, cooling-off
  period, consent, grievance mechanisms.
- Account Aggregator lending: 8.4% of retail+MSME lending by value, 11.8% by
  volume in FY26 (Sahamati) — consented cash-flow data is mainstream.

The Radar computes a transparent exposure score from pre-coded formulas,
flags the exact patterns above, and turns harassment into a documented,
actionable grievance.
"""
from __future__ import annotations

RADAR_VERSION = "2026.11"

# RBI Digital Lending Directions 2025 — the borrower's rights card.
RBI_RIGHTS = [
    {"right": "Key Facts Statement", "detail": "You must receive a KFS — all-inclusive cost, before acceptance."},
    {"right": "Cooling-off period", "detail": "You can exit a digital loan during the cooling-off window by paying principal + proportionate cost."},
    {"right": "Explicit consent", "detail": "Data use and auto-debit need your explicit consent; scope is limited to the purpose."},
    {"right": "Grievance redressal", "detail": "The lender must publish a grievance officer; escalation to RBI-Integrated Ombudsman if unresolved in 30 days."},
    {"right": "No automatic data access", "detail": "Lending apps need explicit permission per purpose — revoke what you never granted."},
]

# Harassment taxonomy for the diary.
HARASSMENT_TYPES = {
    "repeated_calls": "Repeated calls beyond reasonable hours",
    "threats": "Threats of harm or legal action without notice",
    "abuse": "Abusive or humiliating language",
    "contacts_family": "Contacting family, friends or employer",
    "public_shaming": "Contact-list shaming / fake legal notices",
    "other": "Other misconduct",
}

GADGET_PURPOSES = {"gadget"}
REFINANCE_PURPOSES = {"repay_loan"}


def summarise_loans(loans: list[dict], monthly_income: float) -> dict:
    """Pre-coded exposure formulas over the loan inventory."""
    active = [l for l in loans if l.get("status", "active") == "active"]
    count = len(active)
    outstanding = round(sum(float(l.get("amount") or 0) for l in active), 2)
    monthly_emi = round(sum(float(l.get("emi") or 0) for l in active), 2)
    income = max(monthly_income, 0.0)
    dti = round(monthly_emi / income, 3) if income > 0 else 0.0
    total_interest = 0.0
    total_principal = 0.0
    for l in active:
        apr = float(l.get("apr") or 0)
        months = max(int(l.get("tenure_months") or 0), 1)
        amount = float(l.get("amount") or 0)
        r = apr / 100 / 12
        # Closed-form total interest for an amortising loan.
        if r == 0:
            total_interest += 0.0
        else:
            factor = (1 + r) ** months
            e = amount * r * factor / (factor - 1)
            total_interest += max(e * months - amount, 0.0)
        total_principal += amount
    cost_ratio = round(total_interest / total_principal, 3) if total_principal > 0 else 0.0
    return {
        "radar_version": RADAR_VERSION,
        "loan_count": count,
        "total_outstanding": outstanding,
        "monthly_emi": monthly_emi,
        "dti": dti,
        "projected_total_interest": round(total_interest, 2),
        "cost_ratio": cost_ratio,
        "avg_loan_size": round(outstanding / count, 2) if count else 0.0,
        "has_gadget_loan": any(l.get("purpose") in GADGET_PURPOSES for l in active),
        "has_refinance": any(l.get("purpose") in REFINANCE_PURPOSES or l.get("is_refinance") for l in active),
    }


def exposure_score(summary: dict, persona: str) -> dict:
    """0-100 exposure score with the specific flags that drove it.

    Weights are pre-coded and persona-aware: a Gen Z first borrower is held to
    the stricter concurrent-loan standard the Equifax data warns about.
    """
    flags: list[dict] = []
    score = 0.0

    count = summary["loan_count"]
    concurrent_limit = 2 if persona == "genz_first_borrower" else 3
    if count > concurrent_limit:
        score += 25
        flags.append({
            "code": "concurrent_loans",
            "severity": "high" if count > concurrent_limit + 1 else "medium",
            "detail": f"{count} loans running at once (guardrail: {concurrent_limit}). "
                      "Delinquency rises with each added loan (Equifax).",
        })
    elif count == concurrent_limit:
        score += 12
        flags.append({"code": "concurrent_loans", "severity": "medium",
                      "detail": f"You are at the {concurrent_limit}-loan guardrail. The next app loan should be a hard no."})

    dti = summary["dti"]
    if dti >= 0.5:
        score += 25
        flags.append({"code": "dti", "severity": "high",
                      "detail": f"EMIs are {dti * 100:.0f}% of income — above the 50% danger line."})
    elif dti >= 0.35:
        score += 15
        flags.append({"code": "dti", "severity": "medium",
                      "detail": f"EMIs are {dti * 100:.0f}% of income. Keep new EMIs off this plate."})

    if summary["cost_ratio"] >= 0.4:
        score += 20
        flags.append({"code": "cost_ceiling", "severity": "high",
                      "detail": f"Projected interest is {summary['cost_ratio'] * 100:.0f}% of what you borrowed — "
                                "there is no cost ceiling on digital loans (Moneylife Foundation)."})
    elif summary["cost_ratio"] >= 0.25:
        score += 10
        flags.append({"code": "cost_ceiling", "severity": "medium",
                      "detail": f"Projected interest is {summary['cost_ratio'] * 100:.0f}% of principal."})

    if summary["has_refinance"]:
        score += 20
        flags.append({"code": "refinance_chain", "severity": "high",
                      "detail": "A loan taken to repay another loan is a refinancing chain — "
                                "the core of the debt-trap model (ThePrint). Stop the chain, not the symptom."})

    if summary["has_gadget_loan"]:
        score += 10
        flags.append({"code": "gadget_loan", "severity": "medium",
                      "detail": "A gadget loan is active — ~46% of Gen Z borrowing is for gadgets (Business Today). "
                                "This is the easiest EMI to close first."})

    if summary["avg_loan_size"] and summary["avg_loan_size"] <= 20_000 and count >= 3:
        score += 10
        flags.append({"code": "small_ticket_stack", "severity": "medium",
                      "detail": f"Average loan Rs {summary['avg_loan_size']:,.0f} across {count} loans — "
                                f"the small-ticket stacking pattern (avg digital loan Rs 16,238, Moneylife)."})

    score = min(round(score), 100)
    band = "safe" if score <= 25 else "watch" if score <= 55 else "danger"
    return {
        "radar_version": RADAR_VERSION,
        "exposure_score": score,
        "band": band,
        "flags": flags,
        "headline": {
            "safe": "Your borrowing is within guardrails. Keep it that way.",
            "watch": "Early warning signs are showing. Close the smallest-costliest loan first.",
            "danger": "This is the debt-trap pattern. Pause new borrowing and work the exit plan below.",
        }[band],
    }


def exit_plan(summary: dict, persona: str) -> list[dict]:
    """Cheapest-first exit steps, ordered by interest saved per rupee."""
    steps = [
        {"step": 1, "title": "Stop the refinancing chain",
         "detail": "Never take loan N+1 to pay loan N. Each hop adds 25-30% APR interest.",
         "applies": summary["has_refinance"]},
        {"step": 2, "title": "Close the highest-APR small loan first",
         "detail": "Avalanche on cost: highest APR with the smallest balance clears fastest per rupee.",
         "applies": summary["loan_count"] >= 2},
        {"step": 3, "title": "Use the RBI cooling-off window",
         "detail": "Just taken a loan you regret? Exit within the cooling-off period by paying principal + proportionate cost (RBI Directions 2025).",
         "applies": True},
        {"step": 4, "title": "Consolidate only into cheaper credit",
         "detail": "One lower-APR loan replacing several app loans can help — but only if the total cost genuinely falls and old limits are closed.",
         "applies": summary["loan_count"] >= 3},
        {"step": 5, "title": "Ask the lender for restructuring in writing",
         "detail": "Before missing an EMI, request a tenure extension in writing; it is cheaper than penalties and protects your credit record.",
         "applies": summary["dti"] >= 0.35},
    ]
    return [s for s in steps if s["applies"]]


def grievance_letter(user_name: str, lender: str, incidents: list[dict]) -> str:
    """Draft the RBI Digital Lending Directions 2025 grievance letter."""
    lines = [
        f"To: The Grievance Redressal Officer, {lender or '[Lender name]'}",
        f"Subject: Harassment in loan recovery — violation of RBI Digital Lending Directions, 2025",
        "",
        f"Dear Sir/Madam,",
        "",
        f"I, {user_name or '[Your name]'}, hold loan account reference [loan account number] with you. "
        "I wish to record the following recovery conduct:",
    ]
    for i, inc in enumerate(incidents, 1):
        nature = HARASSMENT_TYPES.get(inc.get("nature", "other"), "Misconduct")
        lines.append(f"  {i}. {inc.get('happened_on') or '[date]'} — {nature}. {inc.get('notes', '')}".rstrip())
    lines += [
        "",
        "This conduct violates the RBI Digital Lending Directions, 2025, which require "
        "responsible recovery practices, explicit consent for data use, and a published "
        "grievance mechanism. I request written confirmation of an internal review within "
        "30 days. Failing a satisfactory response, I will escalate to the RBI-Integrated "
        "Ombudsman Scheme and preserve this letter and call records as evidence.",
        "",
        "Regards,",
        user_name or "[Your name]",
        "[Phone] | [Email] | [Loan account number]",
    ]
    return "\n".join(lines)
