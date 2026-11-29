'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'

type ScoreResult = {
  risk_score: number
  band: string
  items: Array<{ key: string; weight: number; question: string; fix: string; passed: boolean }>
  fixes: string[]
  headline: string
}

type Registry = {
  mine: Array<{ id: string; insurer: string; reason_code: string; amount_denied: number; notes: string }>
  aggregate: {
    total_recorded: number
    total_amount_denied: number
    by_reason: Record<string, number>
    taxonomy: Record<string, { label: string; defence: string }>
  }
  escalation: Array<{ level: number; channel: string; detail: string; citation: string }>
}

const BAND_STYLE: Record<string, string> = {
  low: 'bg-emerald-100 text-emerald-800',
  medium: 'bg-amber-100 text-amber-800',
  high: 'bg-rose-100 text-rose-800',
}

/**
 * Rejection Shield — pre-claim defence plus Saarthi's own rejection registry.
 *
 * IRDAI holds no data on WHY claims are denied; the known themes are
 * non-disclosure, exclusions and procedural mistakes. This component scores
 * the claim against those themes before filing, and after a rejection records
 * the reason into the registry that every other family's defence learns from.
 */
export function RejectionShield({ caseId }: { caseId: string }) {
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [score, setScore] = useState<ScoreResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [rejForm, setRejForm] = useState({ reason_code: 'non_disclosure', insurer: '', amount_denied: '', notes: '' })
  const [saved, setSaved] = useState('')
  const { data: registry, mutate: refreshRegistry } = useSWR<Registry>('/api/shield/rejections', apiFetch)

  useEffect(() => {
    if (score) {
      const next: Record<string, boolean> = {}
      for (const item of score.items) next[item.key] = item.passed
      setChecks(next)
    }
  }, [score])

  async function runScore() {
    setBusy(true)
    try {
      const res = await apiFetch<ScoreResult>('/api/shield/score', {
        method: 'POST',
        body: JSON.stringify({ checks }),
      })
      setScore(res)
    } finally {
      setBusy(false)
    }
  }

  async function recordRejection() {
    setBusy(true)
    try {
      const res = await apiFetch<{ defence: string }>('/api/shield/rejections', {
        method: 'POST',
        body: JSON.stringify({ ...rejForm, case_id: caseId, amount_denied: Number(rejForm.amount_denied || 0) }),
      })
      setSaved(res.defence)
      setRejForm({ reason_code: 'non_disclosure', insurer: '', amount_denied: '', notes: '' })
      await refreshRegistry()
    } finally {
      setBusy(false)
    }
  }

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Rejection Shield</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-600">Pre-claim defence</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          IRDAI holds no data on why claims are denied. The known themes — non-disclosure, exclusions, procedural
          mistakes — are scored here before you file, so the rejection never happens.
        </p>
        <ul className="mt-3 space-y-2">
          {[
            ['pre_auth', 'Pre-authorisation taken / intimation sent within 48 hours'],
            ['network_hospital', 'Hospital is in the insurer network'],
            ['disclosure_match', 'Declared conditions match the diagnosis on the bill'],
            ['waiting_period_clear', 'All waiting periods for this condition are over'],
            ['docs_complete', 'Documents itemised and consistent (IDs, spellings, dates)'],
            ['original_bills', 'Original bills, prescriptions and discharge summary in hand'],
          ].map(([key, label]) => (
            <li key={key}>
              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={!!checks[key]}
                  onChange={(e) => setChecks({ ...checks, [key]: e.target.checked })} />
                {label}
              </label>
            </li>
          ))}
        </ul>
        <button type="button" disabled={busy} onClick={runScore}
          className="mt-4 w-full rounded-xl bg-indigo-700 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40">
          {busy ? 'Scoring…' : 'Score the rejection risk'}
        </button>

        {score && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">{score.headline}</p>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${BAND_STYLE[score.band]}`}>
                risk {score.risk_score}/100
              </span>
            </div>
            {score.fixes.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-600">
                {score.fixes.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Was a claim rejected? Record it.</h3>
        <p className="mt-1 text-xs text-slate-500">
          Insurers don&apos;t have to explain rejections to the regulator — so Saarthi keeps the registry itself.
          Your entry (anonymised in the aggregate) sharpens every family&apos;s defence.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="rs-reason" className="text-xs font-medium text-slate-700">Reason the insurer gave</label>
            <select id="rs-reason" className={field} value={rejForm.reason_code}
              onChange={(e) => setRejForm({ ...rejForm, reason_code: e.target.value })}>
              <option value="non_disclosure">Non-disclosure of pre-existing condition</option>
              <option value="exclusion">Policy exclusion / waiting period</option>
              <option value="procedural">Procedural mistake (pre-auth, intimation)</option>
              <option value="document_discrepancy">Document discrepancy cited as misrepresentation</option>
              <option value="network">Non-network hospital</option>
              <option value="other">Other / unstated</option>
            </select>
          </div>
          <div>
            <label htmlFor="rs-insurer" className="text-xs font-medium text-slate-700">Insurer</label>
            <input id="rs-insurer" className={field} value={rejForm.insurer}
              onChange={(e) => setRejForm({ ...rejForm, insurer: e.target.value })} />
          </div>
          <div>
            <label htmlFor="rs-amount" className="text-xs font-medium text-slate-700">Amount denied (₹)</label>
            <input id="rs-amount" type="number" min={0} className={field} value={rejForm.amount_denied}
              onChange={(e) => setRejForm({ ...rejForm, amount_denied: e.target.value })} />
          </div>
          <div>
            <label htmlFor="rs-notes" className="text-xs font-medium text-slate-700">What exactly did they say?</label>
            <input id="rs-notes" className={field} value={rejForm.notes}
              onChange={(e) => setRejForm({ ...rejForm, notes: e.target.value })} />
          </div>
        </div>
        <button type="button" disabled={busy} onClick={recordRejection}
          className="mt-3 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40">
          {busy ? 'Recording…' : 'Record the rejection'}
        </button>
        {saved && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">Defence for next time: {saved}</p>}
      </div>

      {registry && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">The registry so far</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-500">Rejections recorded</p>
              <p className="text-lg font-bold text-slate-900">{registry.aggregate.total_recorded}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase text-slate-500">Money denied</p>
              <p className="text-lg font-bold text-slate-900">{inr(registry.aggregate.total_amount_denied)}</p>
            </div>
          </div>
          {registry.aggregate.total_recorded > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-slate-600">
              {Object.entries(registry.aggregate.by_reason).map(([code, n]) => (
                <li key={code} className="flex justify-between rounded-lg bg-slate-50 px-3 py-1.5">
                  <span>{registry.aggregate.taxonomy[code]?.label ?? code}</span>
                  <span className="font-semibold">{n}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3">
            <p className="text-xs font-semibold text-indigo-900">If it happens anyway — the escalation ladder</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-indigo-800">
              {registry.escalation.map((e) => (
                <li key={e.level}>
                  <span className="font-semibold">{e.channel}:</span> {e.detail} <span className="text-indigo-400">({e.citation})</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
