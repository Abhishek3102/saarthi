'use client'

import { use, useState } from 'react'
import { apiFetch, inr, inrFull } from '@/lib/api'
import { useCase } from '../layout'
import { Button } from '@/components/ui/button'

type LadderStep = { rung: number; key: string; label: string; applied: number; available: number; remaining_after: number; note: string }
type LadderResult = { family_share: number; steps: LadderStep[]; unfunded_remainder: number; loan_needed: boolean }

type LoanResult = { emi: number; tenure_months: number; total_interest: number; total_paid: number; schedule: Array<{ month: number; emi: number; interest: number; principal: number; balance_after: number }> }
type PrepayResult = { revised_tenure_months: number; revised_total_interest: number; interest_saved: number; original_total_interest: number }

const OFFERS = [
  { name: 'Hospital 0% instalment plan', apr: 0, note: 'Ask the billing desk: often available for package procedures.' },
  { name: 'Credit card EMI', apr: 14, note: 'Convenience fee may apply; verify effective APR.' },
  { name: 'Pre-approved personal loan', apr: 18, note: 'Fast disbursal without collateral. Standard benchmark.' },
  { name: 'Credit line / BNPL', apr: 24, note: 'Costly short-term credit. Last option among debt sources.' },
]

const QUIZ = [
  {
    q: 'A loan ad highlights "₹3,667/month easy payments" for ₹40,000. What must you examine first?',
    options: ['Only the advertised EMI', 'Total interest and tenure length, not just EMI', 'Celebrity endorsement'],
    answer: 1,
    why: 'EMI alone disguises borrowing cost. Saarthi evaluates total interest and total payback.',
  },
  {
    q: 'The insurer made a questionable deduction of ₹22,000. When is the best time to raise an inquiry?',
    options: ['After paying commercial loan EMIs', 'Before discharge: early clarification can reduce immediate out-of-pocket cash', 'Never'],
    answer: 1,
    why: 'A prompt query during admission can directly lower the amount demanded at the desk.',
  },
  {
    q: 'You have ₹30,000 in savings and need ₹70,000 to clear the bill. How much should you borrow?',
    options: ['₹70,000', '₹40,000: only the exact unfunded remainder', 'Maximum limit approved by bank'],
    answer: 1,
    why: 'Borrowing beyond the exact gap incurs avoidable compound interest.',
  },
]

export default function CoverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: caseData } = useCase(id)
  const [form, setForm] = useState({ family_share: '70000', savings_available: '30000', savings_buffer: '0', challengeable_amount: '0', other_cover_available: '0', govt_scheme_cover: '0', hospital_discount: '0' })
  const [ladder, setLadder] = useState<LadderResult | null>(null)
  const [apr, setApr] = useState(18)
  const [tenure, setTenure] = useState(12)
  const [loan, setLoan] = useState<LoanResult | null>(null)
  const [prepay, setPrepay] = useState<PrepayResult | null>(null)
  const [recovered, setRecovered] = useState(false)
  const [quizStep, setQuizStep] = useState(0)
  const [quizPicked, setQuizPicked] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const loanNeeded = ladder?.loan_needed ?? false
  const principal = ladder?.unfunded_remainder ?? 0

  async function runLadder() {
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch<LadderResult>(`/api/cases/${id}/gap-ladder`, {
        method: 'POST',
        body: JSON.stringify({
          family_share: Number(form.family_share),
          savings_available: Number(form.savings_available),
          savings_buffer: Number(form.savings_buffer),
          challengeable_amount: Number(form.challengeable_amount),
          other_cover_available: Number(form.other_cover_available),
          govt_scheme_cover: Number(form.govt_scheme_cover),
          hospital_discount: Number(form.hospital_discount),
        }),
      })
      setLadder(res)
      setLoan(null)
      setPrepay(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ladder calculation failed')
    } finally {
      setBusy(false)
    }
  }

  async function calculateLoan() {
    if (!principal) return
    setBusy(true)
    try {
      const res = await apiFetch<LoanResult>(`/api/cases/${id}/loan`, {
        method: 'POST',
        body: JSON.stringify({ principal, apr, tenure_months: tenure }),
      })
      setLoan(res)
    } finally {
      setBusy(false)
    }
  }

  async function calculatePrepayment() {
    setBusy(true)
    try {
      const amt = Number(form.challengeable_amount)
      const prepayAmount = Number.isFinite(amt) && amt > 0 ? amt : 20000
      const res = await apiFetch<PrepayResult>(`/api/cases/${id}/loan/prepay`, {
        method: 'POST',
        body: JSON.stringify({
          prepay_amount: prepayAmount,
          after_emi: 2,
        }),
      })
      setPrepay(res)
      setRecovered(true)
    } catch (e) {
      console.error('Prepayment simulation failed:', e)
    } finally {
      setBusy(false)
    }
  }

  const field =
    'mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 font-mono text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]'

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-base font-bold text-[var(--color-ink)]">Funding gap ladder (cheapest first)</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Explore all non-borrowing options in order: hospital discounts, challengeable deductions, second policies, and emergency savings.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="cov-share" className="text-xs font-semibold text-[var(--color-ink-2)]">Total out-of-pocket needed (₹)</label>
            <input id="cov-share" type="number" min={0} className={field} value={form.family_share} onChange={(e) => setForm({ ...form, family_share: e.target.value })} />
          </div>
          <div>
            <label htmlFor="cov-savings" className="text-xs font-semibold text-[var(--color-ink-2)]">Available savings (₹)</label>
            <input id="cov-savings" type="number" min={0} className={field} value={form.savings_available} onChange={(e) => setForm({ ...form, savings_available: e.target.value })} />
          </div>
          <div>
            <label htmlFor="cov-challenge" className="text-xs font-semibold text-[var(--color-ink-2)]">Contestable deductions from audit (₹)</label>
            <input id="cov-challenge" type="number" min={0} className={field} value={form.challengeable_amount} onChange={(e) => setForm({ ...form, challengeable_amount: e.target.value })} />
          </div>
          <div>
            <label htmlFor="cov-govt" className="text-xs font-semibold text-[var(--color-ink-2)]">Govt scheme / PMJAY cover (₹)</label>
            <input id="cov-govt" type="number" min={0} className={field} value={form.govt_scheme_cover} onChange={(e) => setForm({ ...form, govt_scheme_cover: e.target.value })} />
          </div>
        </div>

        {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

        <Button
          disabled={busy}
          onClick={runLadder}
          className="mt-5"
        >
          {busy ? 'Computing ladder…' : 'Calculate funding sequence'}
        </Button>
      </section>

      {ladder && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Priority funding sequence</h3>
            <span className="rounded-[var(--radius-pill)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-xs font-semibold font-mono text-[var(--color-ink)]">
              Remaining: {inr(ladder.unfunded_remainder)}
            </span>
          </div>

          <div className="space-y-2">
            {ladder.steps.map((s) => (
              <div key={s.rung} className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--color-ink)]">{s.rung}. {s.label}</span>
                  <span className="font-mono font-bold text-[var(--color-ink)]">Applied: {inr(s.applied)}</span>
                </div>
                <p className="mt-1 text-[var(--color-muted)]">{s.note}</p>
                <p className="mt-1 font-mono text-[var(--color-ink-2)]">Remaining gap after step: {inr(s.remaining_after)}</p>
              </div>
            ))}
          </div>

          {loanNeeded ? (
            <div className="rounded-[var(--radius-input)] border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] p-4 text-xs text-[var(--color-warning-ink)] space-y-3">
              <p className="font-bold">
                Unfunded remainder: {inr(principal)}. If borrowing, compare offers strictly by total cost.
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                {OFFERS.map((o) => (
                  <div key={o.name} className="rounded-[var(--radius-sm)] border border-[var(--color-warning)]/30 bg-[var(--color-surface-white)] p-3 text-[var(--color-ink)]">
                    <p className="font-semibold">{o.name}</p>
                    <p className="font-mono text-xs text-[var(--color-muted)]">APR: {o.apr}%</p>
                    <p className="mt-1 text-[11px] text-[var(--color-muted)]">{o.note}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <label className="font-medium text-[var(--color-ink)]">
                  APR assumption (%):
                  <input
                    type="number"
                    min={0}
                    max={48}
                    value={apr}
                    onChange={(e) => setApr(Number(e.target.value))}
                    className="ml-2 w-16 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-2 py-1 font-mono"
                  />
                </label>
                <label className="font-medium text-[var(--color-ink)]">
                  Tenure (months):
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={tenure}
                    onChange={(e) => setTenure(Number(e.target.value))}
                    className="ml-2 w-16 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-2 py-1 font-mono"
                  />
                </label>
                <Button size="xs" disabled={busy} onClick={calculateLoan}>
                  Calculate loan schedule
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-[var(--radius-input)] border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] p-4 text-xs font-semibold text-[var(--color-ink)]">
              Full gap covered by non-debt resources. No borrowing needed.
            </div>
          )}
        </section>
      )}

      {loan && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] space-y-4">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Loan cost estimate</h3>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Monthly EMI</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(loan.emi)}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Tenure</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{loan.tenure_months} mo</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Total interest</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(loan.total_interest)}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Total repayment</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(loan.total_paid)}</p>
            </div>
          </div>

          <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4">
            <h4 className="text-xs font-bold text-[var(--color-ink)]">Early prepayment estimate</h4>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Estimate interest savings if you apply a claim reimbursement to principal in month 2.
            </p>
            <Button
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={calculatePrepayment}
              className="mt-3"
            >
              Calculate prepayment savings
            </Button>

            {prepay && (
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-mono sm:grid-cols-3">
                <div className="rounded-[var(--radius-sm)] bg-[var(--color-surface-white)] p-2">
                  <span className="text-[var(--color-muted)] block text-[11px]">Revised tenure:</span>
                  <span className="font-bold">{prepay.revised_tenure_months} months</span>
                </div>
                <div className="rounded-[var(--radius-sm)] bg-[var(--color-surface-white)] p-2">
                  <span className="text-[var(--color-muted)] block text-[11px]">Interest saved:</span>
                  <span className="font-bold text-[var(--color-accent-deep)]">{inr(prepay.interest_saved)}</span>
                </div>
                <div className="rounded-[var(--radius-sm)] bg-[var(--color-surface-white)] p-2 col-span-2 sm:col-span-1">
                  <span className="text-[var(--color-muted)] block text-[11px]">Revised total interest:</span>
                  <span className="font-bold">{inr(prepay.revised_total_interest)}</span>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h3 className="text-sm font-bold text-[var(--color-ink)]">Borrower self-defense check</h3>
        <p className="mt-1 text-xs text-[var(--color-muted)]">Test key knowledge before signing any medical financing agreement.</p>

        <div className="mt-4 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4 text-xs">
          <p className="font-semibold text-[var(--color-ink)]">{QUIZ[quizStep].q}</p>
          <div className="mt-3 space-y-2">
            {QUIZ[quizStep].options.map((opt, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setQuizPicked(i)}
                className={`block w-full rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                  quizPicked === i
                    ? 'border-[var(--color-accent)] bg-[var(--color-surface-white)] font-semibold text-[var(--color-ink)]'
                    : 'border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] text-[var(--color-ink-2)] hover:border-[var(--color-rule)]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          {quizPicked !== null && (
            <div className="mt-3 space-y-2">
              <p className={`font-semibold ${quizPicked === QUIZ[quizStep].answer ? 'text-[var(--color-accent-deep)]' : 'text-[var(--color-danger-ink)]'}`}>
                {quizPicked === QUIZ[quizStep].answer ? 'Correct!' : 'Notice:'} {QUIZ[quizStep].why}
              </p>
              {quizStep < QUIZ.length - 1 && (
                <Button
                  size="xs"
                  onClick={() => {
                    setQuizStep(quizStep + 1)
                    setQuizPicked(null)
                  }}
                >
                  Next question
                </Button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
