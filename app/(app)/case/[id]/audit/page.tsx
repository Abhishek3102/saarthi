'use client'

import { use, useMemo, useState } from 'react'
import { apiFetch, inr } from '@/lib/api'
import { useCase } from '../layout'
import { RejectionShield } from '@/components/rejection-shield'

type Deduction = { label: string; category: string; amount: number; insurer_note: string }
type AuditResult = {
  deductions: Array<{ label: string; category: string; amount: number; verdict: string; reason: string }>
  totals: { challengeable: number; valid: number; needs_clarification: number }
}
type AppealResult = { letter: string; ai_mode: string; anchor: { mode: string; commitment_hash: string } }

const VERDICT_STYLE: Record<string, { chip: string; label: string }> = {
  challengeable: { chip: 'bg-rose-100 text-rose-800', label: 'Challenge this' },
  valid: { chip: 'bg-slate-100 text-slate-600', label: 'Valid deduction' },
  needs_clarification: { chip: 'bg-amber-100 text-amber-800', label: 'Ask for itemisation' },
}

export default function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: caseData } = useCase(id)
  const [room, setRoom] = useState(5000)
  const [result, setResult] = useState<AuditResult | null>(null)
  const [appeal, setAppeal] = useState<AppealResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const deductions: Deduction[] = useMemo(() => {
    const bill = caseData?.documents.find((d) => d.doc_type === 'FINAL_BILL' || d.doc_type === 'APPROVAL_LETTER')
    const list = (bill?.extracted as { deductions?: Deduction[] } | undefined)?.deductions
    return list ?? []
  }, [caseData])

  async function runAudit() {
    setBusy(true)
    setError('')
    setAppeal(null)
    try {
      const res = await apiFetch<AuditResult>(`/api/cases/${id}/audit`, {
        method: 'POST',
        body: JSON.stringify({ deductions, room_rent_per_day: room }),
      })
      setResult(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Audit failed')
    } finally {
      setBusy(false)
    }
  }

  async function buildAppeal() {
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch<AppealResult>(`/api/cases/${id}/appeal`, { method: 'POST' })
      setAppeal(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Appeal drafting failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Forensic deduction audit</h2>
        <p className="mt-1 text-xs text-slate-500">
          Every deduction the insurer made, classified against the policy and IRDAI guidance. Room rent used by the hospital:
        </p>
        <input
          type="number" min={500} value={room}
          onChange={(e) => setRoom(Number(e.target.value))}
          className="mt-2 w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          aria-label="Room rent per day on the bill"
        />

        {deductions.length === 0 && (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            No deductions on file yet. Upload the final bill or approval letter in the Documents tab — the sample bill includes four deductions to audit.
          </p>
        )}

        {deductions.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {deductions.map((d, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span className="text-slate-700">{d.label}</span>
                <span className="font-semibold text-slate-900">{inr(d.amount)}</span>
              </li>
            ))}
          </ul>
        )}

        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button type="button" disabled={busy || deductions.length === 0} onClick={runAudit} className="mt-4 w-full rounded-xl bg-indigo-700 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40">
          {busy ? 'Auditing…' : 'Run the audit'}
        </button>
      </section>

      {result && (
        <section className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-rose-600 p-3 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-100">Challengeable</p>
              <p className="mt-1 text-base font-bold">{inr(result.totals.challengeable)}</p>
            </div>
            <div className="rounded-2xl bg-slate-700 p-3 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">Valid</p>
              <p className="mt-1 text-base font-bold">{inr(result.totals.valid)}</p>
            </div>
            <div className="rounded-2xl bg-amber-500 p-3 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-100">Unclear</p>
              <p className="mt-1 text-base font-bold">{inr(result.totals.needs_clarification)}</p>
            </div>
          </div>

          <div className="space-y-2">
            {result.deductions.map((d, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{d.label}</p>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${VERDICT_STYLE[d.verdict]?.chip ?? 'bg-slate-100'}`}>
                    {VERDICT_STYLE[d.verdict]?.label ?? d.verdict}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{d.reason}</p>
                <p className="mt-1 text-xs font-semibold text-slate-800">Amount: {inr(d.amount)}</p>
              </div>
            ))}
          </div>

          {result.totals.challengeable > 0 && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
              <p className="text-sm font-semibold text-indigo-900">Recover {inr(result.totals.challengeable)}</p>
              <p className="mt-1 text-xs text-indigo-700">
                File the query with the insurer (15-day clock), then escalate free to the Insurance Ombudsman — awards go up to ₹50 lakh.
              </p>
              <button type="button" disabled={busy} onClick={buildAppeal} className="mt-3 rounded-full bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">
                {busy ? 'Drafting…' : 'Draft the grievance letter'}
              </button>
            </div>
          )}
        </section>
      )}

      {appeal && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Your grievance letter</h3>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${appeal.ai_mode === 'live_gateway' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {appeal.ai_mode === 'live_gateway' ? 'AI-drafted from engine facts' : 'template fallback'}
            </span>
          </div>
          <pre className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">{appeal.letter}</pre>
          <p className="mt-2 break-all font-mono text-[10px] text-slate-400">letter commitment {appeal.anchor.commitment_hash.slice(0, 32)}… ({appeal.anchor.mode})</p>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(appeal.letter)}
            className="mt-3 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Copy letter
          </button>
        </section>
      )}

      <RejectionShield caseId={id} />
    </div>
  )
}
