"""Tests for the persona, SOS, shield and debt engines — pure functions, exact math."""
from app.core import debt_engine, persona, shield_engine, sos_engine


def test_persona_crisis_wins_when_hospital_gap_is_huge():
    seg = persona.classify(
        {"age": 45, "family_income": 30000, "family_members": 5},
        debt_summary={"loan_count": 0, "dti": 0},
        case_context={"has_active_case": True, "entry_mode": "at_hospital_now", "gap_amount": 80000},
    )
    assert seg["persona"] == "crisis_family"
    assert seg["confidence"] > 0


def test_persona_genz_with_stacked_small_loans():
    seg = persona.classify(
        {"age": 23, "self_income": 25000},
        debt_summary={"loan_count": 3, "dti": 0.3, "avg_loan_size": 16000, "has_gadget_loan": True},
    )
    assert seg["persona"] == "genz_first_borrower"


def test_gap_math_uses_the_larger_of_deposit_and_estimate():
    gap = sos_engine.compute_gap(deposit_demanded=80000, insurer_approved=20000,
                                 family_share_estimate=60000, liquid_funds=10000)
    assert gap["governing_need"] == 80000
    assert gap["gap"] == 50000


def test_gap_clears_when_covered():
    gap = sos_engine.compute_gap(80000, 90000, 60000, 0)
    assert gap["gap"] == 0 and gap["gap_severity"] == "clear"


def test_plan_loan_is_last_and_exact():
    gap = sos_engine.compute_gap(80000, 0, 0, 0)
    plan = sos_engine.build_sos_plan(gap, "crisis_family", 30000)
    last = plan["steps"][-1]
    assert last["kind"] == "borrow"
    # The loan covers exactly the remainder left by the step before it.
    assert last["applied_if_approved"] == plan["steps"][-2]["remaining_after"]
    assert plan["loan_needed"]
    # Steps are consent-gated
    assert all(s["consent_required"] for s in plan["steps"])


def test_loan_comparison_prefers_zero_interest():
    offers = sos_engine.compare_loan_offers(50000, 12)
    assert offers[0]["key"] == "family_zero"
    assert offers[0]["total_cost"] == 0
    assert offers[-1]["total_cost"] > offers[0]["total_cost"]


def test_shield_scores_non_disclosure_as_top_risk():
    result = shield_engine.score_claim({"pre_auth": True, "network_hospital": True,
                                        "disclosure_match": False, "waiting_period_clear": True,
                                        "docs_complete": True, "original_bills": True})
    assert result["risk_score"] == 25 and result["band"] == "medium"
    assert any("mismatch" in f.lower() or "records" in f.lower() for f in result["fixes"])


def test_shield_full_checklist_is_low_risk():
    checks = {k: True for k in ["pre_auth", "network_hospital", "disclosure_match",
                                "waiting_period_clear", "docs_complete", "original_bills"]}
    assert shield_engine.score_claim(checks)["band"] == "low"


def test_rejection_registry_aggregates_by_theme():
    stats = shield_engine.rejection_stats([
        {"reason_code": "non_disclosure", "amount_denied": 40000},
        {"reason_code": "procedural", "amount_denied": 10000},
    ])
    assert stats["total_recorded"] == 2
    assert stats["by_theme"]["disclosure"] == 1
    assert stats["total_amount_denied"] == 50000


def test_debt_summary_math():
    s = debt_engine.summarise_loans(
        [{"amount": 16000, "apr": 28, "tenure_months": 6, "emi": 0, "purpose": "gadget"},
         {"amount": 20000, "apr": 30, "tenure_months": 6, "emi": 0, "purpose": "repay_loan", "is_refinance": True}],
        30000,
    )
    assert s["loan_count"] == 2
    assert s["has_gadget_loan"] and s["has_refinance"]
    assert s["projected_total_interest"] > 0


def test_exposure_flags_refinance_chain_and_concurrent_loans():
    s = debt_engine.summarise_loans(
        [{"amount": 16000, "apr": 28, "tenure_months": 6, "emi": 3000, "purpose": "gadget"},
         {"amount": 20000, "apr": 30, "tenure_months": 6, "emi": 4000, "purpose": "repay_loan"},
         {"amount": 15000, "apr": 26, "tenure_months": 6, "emi": 2800, "purpose": "consumption"}],
        30000,
    )
    score = debt_engine.exposure_score(s, "genz_first_borrower")
    codes = {f["code"] for f in score["flags"]}
    assert "refinance_chain" in codes and "concurrent_loans" in codes
    assert score["band"] in ("watch", "danger")


def test_grievance_letter_cites_rbi_2025():
    letter = debt_engine.grievance_letter("Asha", "QuickLoan App",
                                          [{"nature": "threats", "happened_on": "2026-11-20", "notes": "called at 11pm"}])
    assert "RBI Digital Lending Directions, 2025" in letter
    assert "Asha" in letter and "2026-11-20" in letter
