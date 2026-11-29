"""Rejection Shield — pre-claim defence and Saarthi's own rejection registry.

The problem this answers: IRDAI holds no data on WHY health claims are denied
(parliamentary reply, reported by Insurance Business). Known themes from
Insurance Samadhan: non-disclosure, policy exclusions and procedural mistakes.
A widely shared case saw an insurer cite document discrepancies as
misrepresentation. IRDAI fined Star Health Rs 2 crore for unjustified
rejections and deductions (Nov 2026); Bima Bharosa logged ~2.97 lakh
complaints across insurers in FY26.

So the Shield does two things:
1. BEFORE filing: score the claim's rejection risk on the three known themes
   and hand the family a fix-list.
2. AFTER a rejection: record the reason in Saarthi's own registry — building
   the dataset the regulator does not publish — and generate the escalation
   path (insurer grievance -> Bima Bharosa ombudsman) with citations.
"""
from __future__ import annotations

SHIELD_VERSION = "2026.11"

REJECTION_REASONS = {
    "non_disclosure": {
        "label": "Non-disclosure of pre-existing condition",
        "theme": "disclosure",
        "defence": "Declare every prior condition at renewal; attach old discharge summaries proactively.",
    },
    "exclusion": {
        "label": "Policy exclusion / waiting period",
        "theme": "exclusion",
        "defence": "Check the waiting-period calendar before admission; ask the hospital to re-code procedures where legitimate.",
    },
    "procedural": {
        "label": "Procedural mistake (pre-auth, intimation, network)",
        "theme": "procedural",
        "defence": "Take pre-authorisation, intimate within 48 hours, use a network hospital.",
    },
    "document_discrepancy": {
        "label": "Document discrepancy cited as misrepresentation",
        "theme": "procedural",
        "defence": "Keep one consistent set of IDs and spellings across all documents; correct errors in writing, never verbally.",
    },
    "network": {
        "label": "Non-network hospital",
        "theme": "procedural",
        "defence": "Verify empanelment on the insurer's app before admission.",
    },
    "other": {
        "label": "Other / unstated reason",
        "theme": "procedural",
        "defence": "Demand the specific clause in writing — an unstated reason is itself challengeable.",
    },
}

# Weighted checklist. Weights sum to 100.
CHECKLIST = [
    {"key": "pre_auth", "weight": 20, "theme": "procedural",
     "question": "Was pre-authorisation taken (or intimation sent within 48 hours)?",
     "fix": "Cashless requests must be decided within 1 hour and discharge within 3 (IRDAI, May 2024)."},
    {"key": "network_hospital", "weight": 15, "theme": "procedural",
     "question": "Is the hospital in the insurer's network?",
     "fix": "Reimbursement at non-network hospitals invites scrutiny; cashless at network hospitals is safer."},
    {"key": "disclosure_match", "weight": 25, "theme": "disclosure",
     "question": "Do the declared conditions match the diagnosis on the bill?",
     "fix": "Attach old records proactively; a mismatch is the #1 rejection theme (Insurance Samadhan)."},
    {"key": "waiting_period_clear", "weight": 20, "theme": "exclusion",
     "question": "Are all waiting periods for this condition over?",
     "fix": "Check the policy's waiting-period calendar in the Cover Vault before admission."},
    {"key": "docs_complete", "weight": 10, "theme": "procedural",
     "question": "Are all documents itemised and consistent (IDs, spellings, dates)?",
     "fix": "Discrepancies get cited as misrepresentation; correct them in writing before filing."},
    {"key": "original_bills", "weight": 10, "theme": "procedural",
     "question": "Do you have original bills, prescriptions and discharge summary?",
     "fix": "Photocopies are the most common avoidable rejection cause in reimbursement."},
]


def score_claim(checks: dict) -> dict:
    """checks: {check_key: bool}. Returns risk score (0 = safe, 100 = high risk)."""
    passed_weight = 0
    items = []
    for item in CHECKLIST:
        ok = bool(checks.get(item["key"], False))
        if ok:
            passed_weight += item["weight"]
        items.append({**item, "passed": ok})
    risk = 100 - passed_weight
    band = "low" if risk <= 20 else "medium" if risk <= 50 else "high"
    fixes = [i["fix"] for i in items if not i["passed"]]
    return {
        "shield_version": SHIELD_VERSION,
        "risk_score": risk,
        "band": band,
        "items": items,
        "fixes": fixes,
        "headline": {
            "low": "This claim looks well-defended. File it.",
            "medium": "Fix the flagged items before filing — they map to the top rejection themes.",
            "high": "Do not file yet. This claim matches the patterns insurers most often reject.",
        }[band],
    }


def escalation_path(amount_denied: float) -> list[dict]:
    """The three-step escalation ladder with citations, cheapest-first."""
    return [
        {"level": 1, "channel": "Insurer grievance officer",
         "detail": "Written complaint with the claim ID; they must reply within 15 days.",
         "citation": "IRDAI (Protection of Policyholders' Interests) Regulations, 2017"},
        {"level": 2, "channel": "Bima Bharosa portal (IRDAI)",
         "detail": f"Register the complaint at bimabharosa.irdai.gov.in — it goes into the same registry that logged ~2.97 lakh complaints in FY26.",
         "citation": "Bima Bharosa / IRDAI complaint registry"},
        {"level": 3, "channel": "Insurance Ombudsman",
         "detail": f"For disputes up to Rs {min(amount_denied, 50_00_000):,.0f}: complaint within 1 year of the insurer's final reply.",
         "citation": "Ombudsman Rules, 2020"},
    ]


def rejection_stats(records: list[dict]) -> dict:
    """Aggregate Saarthi's registry — the 'why' data IRDAI does not hold."""
    by_reason: dict[str, int] = {}
    by_theme: dict[str, int] = {}
    total_amount = 0.0
    for r in records:
        code = r.get("reason_code", "other")
        by_reason[code] = by_reason.get(code, 0) + 1
        theme = REJECTION_REASONS.get(code, {}).get("theme", "procedural")
        by_theme[theme] = by_theme.get(theme, 0) + 1
        total_amount += float(r.get("amount_denied") or 0)
    return {
        "shield_version": SHIELD_VERSION,
        "total_recorded": len(records),
        "total_amount_denied": round(total_amount, 2),
        "by_reason": by_reason,
        "by_theme": by_theme,
        "taxonomy": REJECTION_REASONS,
        "context": (
            "IRDAI does not publish rejection reasons (parliamentary reply, Insurance Business). "
            "Saarthi records them here — your entry strengthens every other family's defence."
        ),
    }
