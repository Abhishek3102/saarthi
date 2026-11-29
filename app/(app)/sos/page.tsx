'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'

type CaseRow = { id: string; patient_name: string; hospital_name: string; stage: string }

type AssessResponse = {
  plan_id: string
  scene: { time: string; setting: string; demand: number }
  persona: { label: string; guidance: string; drivers: string[]; confidence: number }
  gap: {
    deposit_demanded: number
    family_share_estimate: number
    governing_need: number
    insurer_approved: number
    liquid_funds: number
    gap: number
    gap_severity: string
  }
  plan: {
    steps: Array<{
      step: number
      key: string
      title: string
      detail: string
      potential: number
      applied_if_approved: number
      remaining_after: number
      kind: string
      action: string
    }>
    unfunded_after_plan: number
    loan_needed: boolean
  }
  profile_precise: boolean
}

type ExecuteResponse = {
  executed: Array<{ key: string; title: string; applied: number; draft: string | null }>
  status: string
}

const KIND_STYLE: Record<string, string> = {
  recover: 'border-rose-200 bg-rose-50',
  insurance: 'border-sky-200 bg-sky-50',
  scheme: 'border-emerald-200 bg-emerald-50',
  negotiate: 'border-amber-200 bg-amber-50',
  savings: 'border-slate-200 bg-white',
  borrow: 'border-violet-200 bg-violet-50',
}

export default function SosPage() {
  const { data: cases } = useSWR<CaseRow[]>('/api/cases', apiFetch)
  const [caseId, setCaseId] = useState('')
  const [form, setForm] = useState({ deposit_demanded: '80000', insurer_approved: '0', liquid_funds: '0', savings_available: '0' })
  const [assess, setAssess] = useState<AssessResponse | null>(null)
  const [consent, setConsent] = useState<Record<string, 'yes' | 'no'>>({})
  const [executed, setExecuted] = useState<ExecuteResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const activeCase = cases?.find((c) => c.id === caseId) ?? cases?.[0]

  async function pressSos() {
    if (!activeCase) {
      setError('Start a case first — Money SOS reads the policy and bill from it.')
      return
    }
    setBusy(true)
    setError('')
    setExecuted(null)
    setConsent({})
    try {
      const res = await apiFetch<AssessResponse>('/api/sos/assess', {
        method: 'POST',
        body: JSON.stringify({
          case_id: activeCase.id,
          deposit_demanded: Number(form.deposit_demanded || 0),
          insurer_approved: Number(form.insurer_approved || 0),
          liquid_funds: Number(form.liquid_funds || 0),
          savings_available: Number(form.savings_available || 0),
        }),
      })
      setAssess(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'SOS failed')
    } finally {
      setBusy(false)
    }
  }

  async function executePlan() {
    if (!assess) return
    const approved = Object.entries(consent).filter(([, v]) => v === 'yes').map(([k]) => k)
    setBusy(true)
    try {
      const res = await apiFetch<ExecuteResponse>('/api/sos/execute', {
        method: 'POST',
        body: JSON.stringify({ plan_id: assess.plan_id, approved_steps: approved }),
      })
      setExecuted(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Execution failed')
    } finally {
      setBusy(false)
    }
  }

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

  return (
    <div className="space-y-5">
      {/* The scene — why one button exists */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-6 text-white">
        <p className="font-mono text-xs tracking-widest text-indigo-300">{assess?.scene.time ?? '11:40 PM'}</p>
        <h1 className="mt-2 text-xl font-bold">Money SOS</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-indigo-100">
          A father is in the ICU. The billing desk says: <span className="font-semibold text-white">deposit ₹80,000 by
          morning, or treatment stops.</span> In that moment nobody can read a policy, compute a gap and compare five
          options. Saarthi does it in one press — reads your policy and bill, computes the real money gap in rupees,
          ranks every option cheapest-first, and executes only what you approve.
        </p>
        {!assess && (
          <p className="mt-3 text-xs text-indigo-300">
            {activeCase
              ? `Reading case: ${activeCase.patient_name}${activeCase.hospital_name ? ` · ${activeCase.hospital_name}` : ''}`
              : 'Start a case from Home first, then press the button.'}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">The situation, in numbers</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sos-case" className="text-xs font-medium text-slate-700">Case</label>
            <select id="sos-case" className={field} value={activeCase?.id ?? ''}
              onChange={(e) => setCaseId(e.target.value)}>
              {cases?.map((c) => (
                <option key={c.id} value={c.id}>{c.patient_name} · {c.stage}</option>
              ))}
              {!cases?.length && <option value="">No cases yet</option>}
            </select>
          </div>
          <div>
            <label htmlFor="sos-deposit" className="text-xs font-medium text-slate-700">Deposit the hospital is demanding (₹)</label>
            <input id="sos-deposit" type="number" min={0} className={field} value={form.deposit_demanded}
              onChange={(e) => setForm({ ...form, deposit_demanded: e.target.value })} />
          </div>
          <div>
            <label htmlFor="sos-approved" className="text-xs font-medium text-slate-700">Insurer approved so far (₹, 0 if not yet)</label>
            <input id="sos-approved" type="number" min={0} className={field} value={form.insurer_approved}
              onChange={(e) => setForm({ ...form, insurer_approved: e.target.value })} />
          </div>
          <div>
            <label htmlFor="sos-liquid" className="text-xs font-medium text-slate-700">Cash you can arrange tonight (₹)</label>
            <input id="sos-liquid" type="number" min={0} className={field} value={form.liquid_funds}
              onChange={(e) => setForm({ ...form, liquid_funds: e.target.value })} />
          </div>
          <div>
            <label htmlFor="sos-savings" className="text-xs font-medium text-slate-700">Family savings (₹, optional)</label>
            <input id="sos-savings" type="number" min={0} className={field} value={form.savings_available}
              onChange={(e) => setForm({ ...form, savings_available: e.target.value })} />
          </div>
        </div>
        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button type="button" disabled={busy} onClick={pressSos}
          className="mt-4 w-full rounded-xl bg-rose-600 py-3.5 text-base font-bold text-white shadow-lg shadow-rose-200 transition hover:bg-rose-700 disabled:opacity-40">
          {busy ? 'Computing the gap…' : 'Press SOS — compute my real gap and my options'}
        </button>
      </section>

      {assess && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">The real money gap</h2>
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold uppercase text-indigo-700">
                {assess.persona.label}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">They demand</p>
                <p className="text-sm font-bold text-slate-900">{inr(assess.gap.governing_need)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Insurer covers</p>
                <p className="text-sm font-bold text-slate-900">{inr(assess.gap.insurer_approved)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">You have</p>
                <p className="text-sm font-bold text-slate-900">{inr(assess.gap.liquid_funds)}</p>
              </div>
              <div className="rounded-xl bg-rose-600 p-3 text-white">
                <p className="text-[10px] font-semibold uppercase text-rose-100">The gap</p>
                <p className="text-sm font-bold">{inr(assess.gap.gap)}</p>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {assess.persona.guidance}
              {assess.persona.drivers.length > 0 && ` Why this plan for you: ${assess.persona.drivers.join('; ')}.`}
            </p>
            {!assess.profile_precise && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                This plan uses sensible defaults. Share your profile (above) for sharper scheme eligibility and loan guardrails.
              </p>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Your plan — cheapest money first. Approve each step.</h2>
            {assess.plan.steps.map((s) => (
              <div key={s.key} className={`rounded-2xl border p-4 ${KIND_STYLE[s.kind] ?? 'border-slate-200 bg-white'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{s.step}. {s.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{s.detail}</p>
                    <p className="mt-2 text-xs font-semibold text-slate-800">
                      Can close up to {inr(s.potential)} of the gap
                      {s.remaining_after >= 0 && s.step < assess.plan.steps.length && ` · gap after: ${inr(s.remaining_after)}`}
                    </p>
                    <p className="mt-1 text-xs italic text-slate-500">{s.action}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <label htmlFor={`consent-${s.key}`} className="text-xs font-medium text-slate-600">Do this for me?</label>
                  <select
                    id={`consent-${s.key}`}
                    value={consent[s.key] ?? ''}
                    onChange={(e) => setConsent({ ...consent, [s.key]: e.target.value as 'yes' | 'no' })}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    <option value="">Choose…</option>
                    <option value="yes">Yes — do it</option>
                    <option value="no">No — skip this</option>
                  </select>
                </div>
              </div>
            ))}
            <div className="rounded-2xl bg-slate-900 p-4 text-white">
              <p className="text-sm font-semibold">
                {assess.plan.loan_needed
                  ? `After every option: ${inr(assess.plan.unfunded_after_plan)} may still need borrowing — compared on total cost, never EMI alone.`
                  : 'Good news: the plan can close the entire gap without borrowing a rupee.'}
              </p>
            </div>
            <button type="button" disabled={busy || Object.values(consent).every((v) => v !== 'yes')}
              onClick={executePlan}
              className="w-full rounded-xl bg-indigo-700 py-3 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-40">
              {busy ? 'Executing…' : 'Execute the approved steps'}
            </button>
          </section>
        </>
      )}

      {executed && executed.executed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Done — your drafts and next actions</h2>
          {executed.executed.map((e) => (
            <div key={e.key} className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-sm font-semibold text-emerald-900">{e.title} · {inr(e.applied)} targeted</p>
              {e.draft && (
                <>
                  <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl bg-white p-3 font-sans text-xs leading-relaxed text-slate-700">{e.draft}</pre>
                  <button type="button" onClick={() => navigator.clipboard?.writeText(e.draft ?? '')}
                    className="mt-2 rounded-full border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800">
                    Copy
                  </button>
                </>
              )}
            </div>
          ))}
          <p className="text-xs text-slate-500">Every approved step is recorded in your consent ledger (Privacy tab).</p>
        </section>
      )}
    </div>
  )
}
