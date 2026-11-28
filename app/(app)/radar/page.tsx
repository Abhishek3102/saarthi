'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'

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

const BAND: Record<string, { bar: string; chip: string }> = {
  safe: { bar: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-800' },
  watch: { bar: 'bg-amber-500', chip: 'bg-amber-100 text-amber-800' },
  danger: { bar: 'bg-rose-600', chip: 'bg-rose-100 text-rose-800' },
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

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
  const band = BAND[data?.exposure.band ?? 'safe']

  return (
    <div className="space-y-5">
      <section>
        <h1 className="text-xl font-bold text-slate-900">Debt Safety Radar</h1>
        <p className="mt-1 text-sm text-slate-500">
          No regulator caps how many digital loans you can hold or what they can cost. This radar does — with
          pre-coded guardrails built from the 2026 evidence on Gen Z borrowing, stacking and refinancing chains.
        </p>
      </section>

      {data && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Exposure score</h2>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${band.chip}`}>
                {data.exposure.band} · {data.exposure.exposure_score}/100
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${band.bar}`} style={{ width: `${data.exposure.exposure_score}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-600">{data.exposure.headline}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Active loans</p>
                <p className="text-sm font-bold text-slate-900">{data.summary.loan_count}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Monthly EMI</p>
                <p className="text-sm font-bold text-slate-900">{inr(data.summary.monthly_emi)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">EMI / income</p>
                <p className="text-sm font-bold text-slate-900">{Math.round(data.summary.dti * 100)}%</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Projected interest</p>
                <p className="text-sm font-bold text-slate-900">{inr(data.summary.projected_total_interest)}</p>
              </div>
            </div>
            {data.exposure.flags.length > 0 && (
              <ul className="mt-3 space-y-2">
                {data.exposure.flags.map((f, i) => (
                  <li key={i} className={`rounded-xl px-3 py-2 text-xs ${f.severity === 'high' ? 'bg-rose-50 text-rose-900' : 'bg-amber-50 text-amber-900'}`}>
                    <span className="font-bold uppercase">{f.severity}</span> — {f.detail}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs italic text-slate-500">{data.persona.label}: {data.persona.guidance}</p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Your loans</h2>
            {data.loans.length === 0 ? (
              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                No loans logged. Add each one below — the radar only works when it can see the full picture.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.loans.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {l.lender || 'Unnamed lender'} · {inr(l.amount)} @ {l.apr}%
                        {l.is_refinance && <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">refinance</span>}
                        {l.purpose === 'gadget' && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">gadget</span>}
                      </p>
                      <p className="text-xs text-slate-500">EMI {inr(l.emi)} × {l.tenure_months} months</p>
                    </div>
                    <button type="button" onClick={() => closeLoan(l.id)}
                      className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-white">
                      Closed
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="dl-lender" className="text-xs font-medium text-slate-700">Lender / app</label>
                <input id="dl-lender" className={field} value={form.lender} onChange={(e) => setForm({ ...form, lender: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-amount" className="text-xs font-medium text-slate-700">Outstanding (₹)</label>
                <input id="dl-amount" type="number" min={0} className={field} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-apr" className="text-xs font-medium text-slate-700">APR %</label>
                <input id="dl-apr" type="number" min={0} max={60} className={field} value={form.apr} onChange={(e) => setForm({ ...form, apr: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-tenure" className="text-xs font-medium text-slate-700">Months left</label>
                <input id="dl-tenure" type="number" min={1} max={120} className={field} value={form.tenure_months} onChange={(e) => setForm({ ...form, tenure_months: e.target.value })} />
              </div>
              <div>
                <label htmlFor="dl-purpose" className="text-xs font-medium text-slate-700">What is it for?</label>
                <select id="dl-purpose" className={field} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })}>
                  {PURPOSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </div>
              <label className="flex items-end gap-2 pb-2 text-xs text-slate-600">
                <input type="checkbox" checked={form.is_refinance} onChange={(e) => setForm({ ...form, is_refinance: e.target.checked })} />
                Taken to repay another loan
              </label>
            </div>
            <button type="button" disabled={busy || !form.amount} onClick={addLoan}
              className="mt-3 rounded-full bg-indigo-700 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-40">
              Add loan
            </button>
          </section>

          {data.exit_plan.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">Your exit plan — cheapest first</h2>
              <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs text-slate-600">
                {data.exit_plan.map((s) => (
                  <li key={s.step}><span className="font-semibold text-slate-900">{s.title}.</span> {s.detail}</li>
                ))}
              </ol>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Harassment diary</h2>
            <p className="mt-1 text-xs text-slate-500">
              Missed an EMI and the calls turned ugly? Log every incident. A dated diary turns stress into a
              documented grievance under the RBI Digital Lending Directions, 2025.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="hl-lender" className="text-xs font-medium text-slate-700">Lender / app</label>
                <input id="hl-lender" className={field} value={hForm.lender} onChange={(e) => setHForm({ ...hForm, lender: e.target.value })} />
              </div>
              <div>
                <label htmlFor="hl-date" className="text-xs font-medium text-slate-700">When</label>
                <input id="hl-date" type="date" className={field} value={hForm.happened_on} onChange={(e) => setHForm({ ...hForm, happened_on: e.target.value })} />
              </div>
              <div>
                <label htmlFor="hl-nature" className="text-xs font-medium text-slate-700">What happened</label>
                <select id="hl-nature" className={field} value={hForm.nature} onChange={(e) => setHForm({ ...hForm, nature: e.target.value })}>
                  {Object.entries(data.harassment_types).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="hl-notes" className="text-xs font-medium text-slate-700">Details</label>
                <input id="hl-notes" className={field} value={hForm.notes} onChange={(e) => setHForm({ ...hForm, notes: e.target.value })} />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={logHarassment}
                className="rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40">
                Log incident
              </button>
              <button type="button" disabled={busy || data.harassment.length === 0} onClick={draftLetter}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                Draft the grievance letter
              </button>
            </div>
            {data.harassment.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {data.harassment.map((h) => (
                  <li key={h.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">{h.happened_on || 'Undated'}</span> · {h.lender || 'Lender'} — {data.harassment_types[h.nature] ?? h.nature}
                    {h.notes && <span className="text-slate-400"> · {h.notes}</span>}
                  </li>
                ))}
              </ul>
            )}
            {letter && (
              <pre className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">{letter}</pre>
            )}
          </section>

          <section className="rounded-2xl bg-gradient-to-br from-indigo-700 to-indigo-900 p-5 text-white">
            <p className="text-sm font-semibold">Your rights (RBI Digital Lending Directions, 2025)</p>
            <ul className="mt-2 space-y-1.5 text-xs text-indigo-100">
              {data.rights.map((r) => (
                <li key={r.right}>· <span className="font-semibold text-white">{r.right}:</span> {r.detail}</li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
