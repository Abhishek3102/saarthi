'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'
import { Button } from '@/components/ui/button'

type Overview = {
  loans: Array<{ id: string; lender: string; amount: number; apr: number; tenure_months: number; emi: number; purpose: string; is_refinance: boolean }>
  summary: {
    loan_count: number
    total_outstanding: number
    monthly_emi: number
    dti: number
    projected_total_interest: number
    cost_ratio: number
    avg_loan_size: number
  }
  persona: { label: string; guidance: string }
  exposure: {
    exposure_score: number
    band: string
    headline: string
    flags: Array<{ code: string; severity: string; detail: string }>
  }
  exit_plan: Array<{ step: number; title: string; detail: string }>
  rights: Array<{ right: string; detail: string }>
  harassment: Array<{ id: string; lender: string; happened_on: string; nature: string; notes: string }>
  harassment_types: Record<string, string>
  profile_precise: boolean
}

const PURPOSES = [
  ['medical', 'Medical emergency'],
  ['gadget', 'Gadget / electronics'],
  ['education', 'Education'],
  ['consumption', 'Daily consumption'],
  ['repay_loan', 'To repay another loan'],
  ['other', 'Other'],
]

export default function RadarPage() {
  const { data, mutate } = useSWR<Overview>('/api/debt/overview', apiFetch)
  const [form, setForm] = useState({ lender: '', amount: '', apr: '24', tenure_months: '6', purpose: 'consumption', is_refinance: false })
  const [hForm, setHForm] = useState({ lender: '', happened_on: '', nature: 'repeated_calls', notes: '' })
  const [letter, setLetter] = useState('')
  const [busy, setBusy] = useState(false)

  async function addLoan() {
    setBusy(true)
    try {
      await apiFetch('/api/debt/loans', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount), apr: Number(form.apr), tenure_months: Number(form.tenure_months) }),
      })
      setForm({ lender: '', amount: '', apr: '24', tenure_months: '6', purpose: 'consumption', is_refinance: false })
      await mutate()
    } finally {
      setBusy(false)
    }
  }

  async function closeLoan(id: string) {
    await apiFetch(`/api/debt/loans/${id}`, { method: 'DELETE' })
    await mutate()
  }

  async function logHarassment() {
    setBusy(true)
    try {
      await apiFetch('/api/debt/harassment', { method: 'POST', body: JSON.stringify(hForm) })
      setHForm({ lender: '', happened_on: '', nature: 'repeated_calls', notes: '' })
      await mutate()
    } finally {
      setBusy(false)
    }
  }

  async function draftLetter() {
    setBusy(true)
    try {
      const res = await apiFetch<{ letter: string }>('/api/debt/grievance')
      setLetter(res.letter)
    } finally {
      setBusy(false)
    }
  }

  const field =
    'mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--color-ink)]">Debt Safety Radar</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          Audit outstanding debt, monitor refinancing risk, and generate grievance letters under RBI Digital Lending Directions, 2025.
        </p>
      </div>

      {data && (
        <>
          <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--color-ink)]">Debt exposure assessment</h2>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">{data.exposure.headline}</p>
              </div>
              <span className="rounded-[var(--radius-pill)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-xs font-semibold font-mono text-[var(--color-ink)]">
                Score {data.exposure.exposure_score}/100 ({data.exposure.band})
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">Active loans</p>
                <p className="text-base font-bold font-mono text-[var(--color-ink)]">{data.summary.loan_count}</p>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">Total outstanding</p>
                <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(data.summary.total_outstanding)}</p>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">Monthly EMI</p>
                <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(data.summary.monthly_emi)}</p>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">Projected interest</p>
                <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(data.summary.projected_total_interest)}</p>
              </div>
            </div>

            {data.exposure.flags.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {data.exposure.flags.map((f, i) => (
                  <li
                    key={i}
                    className={`rounded-[var(--radius-input)] px-3 py-2 text-xs border ${
                      f.severity === 'high'
                        ? 'border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)]'
                        : 'border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]'
                    }`}
                  >
                    <span className="font-semibold font-mono">{f.severity}:</span> {f.detail}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-[var(--color-muted)]">{data.persona.label}: {data.persona.guidance}</p>
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Logged loans</h2>
            {data.loans.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--color-muted)]">
                No loans recorded. Add current entries below to calculate accurate debt safety ratios.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.loans.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-3 py-2.5">
                    <div>
                      <p className="text-sm font-semibold text-[var(--color-ink)]">
                        {l.lender || 'Unnamed lender'} · <span className="font-mono">{inr(l.amount)}</span> @ <span className="font-mono">{l.apr}%</span>
                        {l.is_refinance && <span className="ml-2 rounded-[var(--radius-pill)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-danger-ink)]">refinance</span>}
                        {l.purpose === 'gadget' && <span className="ml-2 rounded-[var(--radius-pill)] border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-warning-ink)]">gadget</span>}
                      </p>
                      <p className="text-xs text-[var(--color-muted)]">EMI <span className="font-mono">{inr(l.emi)}</span> for <span className="font-mono">{l.tenure_months}</span> months</p>
                    </div>
                    <Button variant="outline" size="xs" onClick={() => closeLoan(l.id)}>
                      Mark closed
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="dl-lender" className="text-xs font-medium text-[var(--color-ink-2)]">Lender / app</label>
                <input id="dl-lender" className={field} value={form.lender} onChange={(e) => setForm({ ...form, lender: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-amount" className="text-xs font-medium text-[var(--color-ink-2)]">Outstanding (₹)</label>
                <input id="dl-amount" type="number" min={0} className={`${field} font-mono`} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-apr" className="text-xs font-medium text-[var(--color-ink-2)]">APR %</label>
                <input id="dl-apr" type="number" min={0} max={60} className={`${field} font-mono`} value={form.apr} onChange={(e) => setForm({ ...form, apr: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-tenure" className="text-xs font-medium text-[var(--color-ink-2)]">Months left</label>
                <input id="dl-tenure" type="number" min={1} max={120} className={`${field} font-mono`} value={form.tenure_months} onChange={(e) => setForm({ ...form, tenure_months: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-purpose" className="text-xs font-medium text-[var(--color-ink-2)]">Purpose</label>
                <select id="dl-purpose" className={field} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })}>
                  {PURPOSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 pb-1 text-xs text-[var(--color-ink-2)]">
                <input type="checkbox" checked={form.is_refinance} onChange={(e) => setForm({ ...form, is_refinance: e.target.checked })} className="rounded border-[var(--color-rule)] accent-[var(--color-accent)]" />
                Taken to repay another loan
              </label>
            </div>

            <Button size="sm" disabled={busy || !form.amount} onClick={addLoan} className="mt-4">
              Add loan entry
            </Button>
          </section>

          {data.exit_plan.length > 0 && (
            <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
              <h2 className="text-sm font-bold text-[var(--color-ink)]">Recommended payoff sequence (cheapest first)</h2>
              <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs text-[var(--color-ink-2)]">
                {data.exit_plan.map((s) => (
                  <li key={s.step}><span className="font-semibold text-[var(--color-ink)]">{s.title}:</span> {s.detail}</li>
                ))}
              </ol>
            </section>
          )}

          <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Harassment log and grievance</h2>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Log any unacceptable contact behavior. Under RBI Digital Lending Directions 2025, documented records support regulatory complaints.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="hl-lender" className="text-xs font-medium text-[var(--color-ink-2)]">Lender / app</label>
                <input id="hl-lender" className={field} value={hForm.lender} onChange={(e) => setHForm({ ...hForm, lender: e.target.value })} />
              </div>
              <div>
                <label htmlFor="hl-date" className="text-xs font-medium text-[var(--color-ink-2)]">Date</label>
                <input id="hl-date" type="date" className={field} value={hForm.happened_on} onChange={(e) => setHForm({ ...hForm, happened_on: e.target.value })} />
              </div>
              <div>
                <label htmlFor="hl-nature" className="text-xs font-medium text-[var(--color-ink-2)]">Nature of conduct</label>
                <select id="hl-nature" className={field} value={hForm.nature} onChange={(e) => setHForm({ ...hForm, nature: e.target.value })}>
                  {Object.entries(data.harassment_types).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="hl-notes" className="text-xs font-medium text-[var(--color-ink-2)]">Notes / call details</label>
                <input id="hl-notes" className={field} value={hForm.notes} onChange={(e) => setHForm({ ...hForm, notes: e.target.value })} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={logHarassment}>
                Log incident
              </Button>
              <Button variant="outline" size="sm" disabled={busy || data.harassment.length === 0} onClick={draftLetter}>
                Draft grievance letter
              </Button>
            </div>
            {data.harassment.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {data.harassment.map((h) => (
                  <li key={h.id} className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-ink-2)]">
                    <span className="font-semibold text-[var(--color-ink)] font-mono">{h.happened_on || 'Undated'}</span> · {h.lender || 'Lender'} — {data.harassment_types[h.nature] ?? h.nature}
                    {h.notes && <span className="text-[var(--color-muted)]"> · {h.notes}</span>}
                  </li>
                ))}
              </ul>
            )}
            {letter && (
              <pre className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 font-mono text-xs leading-relaxed text-[var(--color-ink)]">{letter}</pre>
            )}
          </section>

          <section className="rounded-[var(--radius-card)] bg-[var(--color-ink)] p-5 text-[var(--color-paper)]">
            <p className="text-sm font-bold">Your borrower rights (RBI Directions, 2025)</p>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--color-paper-2)]">
              {data.rights.map((r) => (
                <li key={r.right}>· <span className="font-semibold text-[var(--color-paper)]">{r.right}:</span> {r.detail}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
