'use client'

import { use, useState } from 'react'
import { apiFetch, inr, inrFull } from '@/lib/api'
import { useCase } from '../layout'

type LadderStep = { rung: number; key: string; label: string; applied: number; available: number; remaining_after: number; note: string }
type LadderResult = { family_share: number; steps: LadderStep[]; unfunded_remainder: number; loan_needed: boolean }

type LoanResult = { emi: number; tenure_months: number; total_interest: number; total_paid: number; schedule: Array<{ month: number; emi: number; interest: number; principal: number; balance_after: number }> }
type PrepayResult = { revised_tenure_months: number; revised_total_interest: number; interest_saved: number; original_total_interest: number }

const OFFERS = [
  { name: 'Hospital 0% instalment plan', apr: 0, note: 'Ask the billing desk — often available for package procedures.' },
  { name: 'Credit card EMI', apr: 14, note: 'Convenience fee may apply; check the effective rate.' },
  { name: 'Pre-approved personal loan', apr: 18, note: 'Fast disbursal, no collateral. The demo default.' },
  { name: 'Credit line / BNPL', apr: 24, note: 'Convenient but expensive — last among loans.' },
]

const QUIZ = [
  {
    q: 'A loan ad says "₹3,667/month, easy!" for ₹40,000. What must you check?',
    options: ['Only the EMI', 'Total interest and tenure, not just the EMI', 'The celebrity in the ad'],
    answer: 1,
    why: 'EMI alone hides the cost. Saarthi always shows total interest and tenure next to the EMI.',
  },
  {
    q: 'The insurer wrongly cut ₹22,000. When is the best time to fight it?',
    options: ['After paying the loan', 'Before discharge — it can shrink the gap itself', 'Never, it is hopeless'],
    answer: 1,
    why: 'A filed query before discharge can reduce what you must arrange today.',
  },
  {
    q: 'You have ₹30,000 savings and need ₹70,000. How much should you borrow?',
    options: ['₹70,000', '₹40,000 — only the unfunded remainder', 'As much as the bank offers'],
    answer: 1,
    why: 'Borrowing more than the gap means paying interest on money you did not need.',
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
      setPrepay(null)
      setRecovered(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }

  async function createLoan() {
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

  async function simulateRecovery() {
    setBusy(true)
    try {
      await apiFetch(`/api/cases/${id}/recovery/simulate`, { method: 'POST', body: JSON.stringify({ amount: 22000 }) })
      setRecovered(true)
    } finally {
      setBusy(false)
    }
  }

  async function doPrepay() {
    setBusy(true)
    try {
      const res = await apiFetch<PrepayResult>(`/api/cases/${id}/loan/prepay`, {
        method: 'POST',
        body: JSON.stringify({ prepay_amount: 22000, after_emi: 2 }),
      })
      setPrepay(res)
    } finally {
      setBusy(false)
    }
  }

  const quiz = QUIZ[quizStep]

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">The Gap Ladder — cheapest money first</h2>
        <p className="mt-1 text-xs text-slate-500">A loan is the last rung, only for the exact remainder. Fill what you have; Saarthi ranks the rest.</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            ['family_share', 'Family share to fund'],
            ['savings_available', 'Savings available'],
            ['savings_buffer', 'Emergency buffer to keep'],
            ['challengeable_amount', 'Disputed (pending) amount'],
            ['other_cover_available', 'Other insurance cover'],
            ['govt_scheme_cover', 'Govt scheme cover'],
            ['hospital_discount', 'Hospital discount offered'],
          ].map(([key, label]) => (
            <label key={key} className="block">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
              <input
                type="number" min={0}
                value={form[key as keyof typeof form]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                className="mt-0.5 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
              />
            </label>
          ))}
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button type="button" onClick={runLadder} disabled={busy} className="mt-4 w-full rounded-xl bg-indigo-700 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40">
          {busy ? 'Building…' : 'Build my ladder'}
        </button>
      </section>

      {ladder && (
        <section className="space-y-2">
          {ladder.steps.map((s) => (
            <div key={s.key} className={`rounded-2xl border p-4 ${s.applied > 0 ? 'border-indigo-200 bg-indigo-50/60' : 'border-slate-200 bg-white opacity-60'}`}>
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">Rung {s.rung}: {s.label}</p>
                <span className={`text-sm font-bold ${s.applied > 0 ? 'text-indigo-700' : 'text-slate-300'}`}>{inr(s.applied)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{s.note}</p>
            </div>
          ))}
          <div className={`rounded-2xl p-4 text-white ${ladder.loan_needed ? 'bg-slate-900' : 'bg-emerald-600'}`}>
            <p className="text-sm font-bold">{ladder.loan_needed ? `Loan needed: only ${inr(ladder.unfunded_remainder)}` : 'Gap fully funded without any loan'}</p>
            <p className="mt-0.5 text-xs opacity-80">{ladder.loan_needed ? 'Compare offers on total cost below — never on EMI alone.' : 'The ladder covered everything. Keep the buffer intact.'}</p>
          </div>
        </section>
      )}

      {loanNeeded && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Compare loan offers on total cost</h2>
          <p className="mt-1 text-xs text-slate-500">Borrowing exactly {inr(principal)}. Same tenure, different APR — see what interest really costs.</p>
          <div className="mt-3 space-y-2">
            {OFFERS.map((o) => {
              const r = 0
              const approxInterest = o.apr === 0 ? 0 : Math.round(principal * (o.apr / 100) * (tenure / 24))
              return (
                <button
                  key={o.name}
                  type="button"
                  onClick={() => { setApr(o.apr); setLoan(null); setPrepay(null) }}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                    apr === o.apr ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>
                    <span className="block font-semibold text-slate-800">{o.name}</span>
                    <span className="block text-slate-500">{o.note}</span>
                  </span>
                  <span className="text-right">
                    <span className="block font-bold text-slate-900">{o.apr}% p.a.</span>
                    <span className="block text-[10px] text-slate-400">≈ {inr(approxInterest + r)} interest</span>
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-4 flex items-center gap-3">
            <label className="flex-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Tenure: {tenure} months</span>
              <input type="range" min={3} max={36} value={tenure} onChange={(e) => setTenure(Number(e.target.value))} className="w-full accent-indigo-700" />
            </label>
            <button type="button" onClick={createLoan} disabled={busy} className="rounded-full bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">
              Show exact schedule
            </button>
          </div>

          {loan && (
            <div className="mt-4 rounded-xl bg-slate-900 p-4 text-white">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><p className="text-[10px] uppercase text-slate-400">EMI</p><p className="text-base font-bold">{inr(loan.emi)}</p></div>
                <div><p className="text-[10px] uppercase text-slate-400">Total interest</p><p className="text-base font-bold">{inr(loan.total_interest)}</p></div>
                <div><p className="text-[10px] uppercase text-slate-400">Tenure</p><p className="text-base font-bold">{loan.tenure_months} mo</p></div>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-medium text-indigo-300">Show month-by-month schedule</summary>
                <div className="mt-2 max-h-48 overflow-y-auto rounded-lg bg-slate-800 p-2 font-mono text-[10px] leading-relaxed">
                  {loan.schedule.map((r) => (
                    <div key={r.month} className="flex justify-between">
                      <span>M{r.month}</span><span>EMI {inrFull(r.emi)}</span><span>int {inrFull(r.interest)}</span><span>bal {inrFull(r.balance_after)}</span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}
        </section>
      )}

      {loan && (
        <section className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
          <h2 className="text-sm font-semibold text-teal-900">The recovery loop</h2>
          <p className="mt-1 text-xs text-teal-800">
            If the challenged {inr(22000)} comes back, prepaying the loan is the fastest way to turn recovery into savings.
          </p>
          {!recovered ? (
            <button type="button" onClick={simulateRecovery} disabled={busy} className="mt-3 rounded-full bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
              Simulate: insurer credits ₹22,000 (demo)
            </button>
          ) : (
            <>
              <p className="mt-3 rounded-lg bg-white px-3 py-2 text-xs font-medium text-teal-900">₹22,000 credited. Now prepay after EMI 2 — EMI stays the same, tenure shrinks.</p>
              <button type="button" onClick={doPrepay} disabled={busy} className="mt-2 rounded-full bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50">
                {busy ? 'Calculating…' : 'Prepay ₹22,000 after EMI 2'}
              </button>
            </>
          )}
          {prepay && (
            <div className="mt-3 rounded-xl bg-white p-4">
              <p className="text-center text-2xl font-bold text-teal-700">{inr(prepay.interest_saved)} saved</p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                <div><p className="text-[10px] uppercase text-slate-400">Interest before</p><p className="font-bold text-slate-800">{inr(prepay.original_total_interest)}</p></div>
                <div><p className="text-[10px] uppercase text-slate-400">Interest after</p><p className="font-bold text-slate-800">{inr(prepay.revised_total_interest)}</p></div>
                <div><p className="text-[10px] uppercase text-slate-400">Tenure</p><p className="font-bold text-slate-800">{prepay.revised_tenure_months} mo</p></div>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">3-question money check</h2>
        {quizStep >= QUIZ.length ? (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">All three answered. You borrow smarter than most loan apps want you to.</p>
        ) : (
          <>
            <p className="mt-2 text-xs font-medium text-slate-700">{quizStep + 1}/{QUIZ.length}. {quiz.q}</p>
            <div className="mt-2 space-y-1.5">
              {quiz.options.map((o, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setQuizPicked(i)}
                  className={`w-full rounded-xl border px-3 py-2 text-left text-xs ${
                    quizPicked === i ? 'border-indigo-400 bg-indigo-50 font-medium' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
            {quizPicked !== null && (
              <div className="mt-2">
                <p className={`text-xs font-semibold ${quizPicked === quiz.answer ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {quizPicked === quiz.answer ? 'Correct.' : 'Not quite.'}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">{quiz.why}</p>
                <button
                  type="button"
                  onClick={() => { setQuizStep(quizStep + 1); setQuizPicked(null) }}
                  className="mt-2 rounded-full bg-indigo-700 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Next question
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
