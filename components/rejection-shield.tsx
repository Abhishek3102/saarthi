'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'
import { Button } from '@/components/ui/button'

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
  low: 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border border-[var(--color-accent)]/30',
  medium: 'bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)] border border-[var(--color-warning)]/30',
  high: 'bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)] border border-[var(--color-danger)]/30',
}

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

  const field =
    'mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2'

  return (
    <section className="space-y-4">
      <div className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Rejection Shield</h2>
          <span className="rounded-[var(--radius-pill)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-ink-2)] border border-[var(--color-rule-subtle)]">
            Pre-claim defence
          </span>
        </div>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          IRDAI holds no data on why claims are denied. The common triggers — non-disclosure, exclusions, procedural mistakes — are scored here before you file.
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
              <label className="flex items-start gap-2 text-xs text-[var(--color-ink-2)]">
                <input
                  type="checkbox"
                  className="mt-0.5 rounded border-[var(--color-rule)] accent-[var(--color-accent)]"
                  checked={!!checks[key]}
                  onChange={(e) => setChecks({ ...checks, [key]: e.target.checked })}
                />
                {label}
              </label>
            </li>
          ))}
        </ul>

        <Button
          type="button"
          disabled={busy}
          onClick={runScore}
          className="mt-4 w-full"
        >
          {busy ? 'Scoring…' : 'Score rejection risk'}
        </Button>

        {score && (
          <div className="mt-4 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--color-ink)]">{score.headline}</p>
              <span className={`rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-bold font-mono ${BAND_STYLE[score.band]}`}>
                risk {score.risk_score}/100
              </span>
            </div>
            {score.fixes.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[var(--color-ink-2)]">
                {score.fixes.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h3 className="text-sm font-bold text-[var(--color-ink)]">Was a claim rejected? Record it</h3>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Insurers do not publish rejection details openly. Saarthi maintains this registry so each recorded denial strengthens advice for other families.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="rs-reason" className="text-xs font-medium text-[var(--color-ink-2)]">Reason given by insurer</label>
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
            <label htmlFor="rs-insurer" className="text-xs font-medium text-[var(--color-ink-2)]">Insurer name</label>
            <input id="rs-insurer" className={field} value={rejForm.insurer}
              onChange={(e) => setRejForm({ ...rejForm, insurer: e.target.value })} />
          </div>
          <div>
            <label htmlFor="rs-amount" className="text-xs font-medium text-[var(--color-ink-2)]">Amount denied (₹)</label>
            <input id="rs-amount" type="number" min={0} className={`${field} font-mono`} value={rejForm.amount_denied}
              onChange={(e) => setRejForm({ ...rejForm, amount_denied: e.target.value })} />
          </div>
          <div>
            <label htmlFor="rs-notes" className="text-xs font-medium text-[var(--color-ink-2)]">Exact reason text / notes</label>
            <input id="rs-notes" className={field} value={rejForm.notes}
              onChange={(e) => setRejForm({ ...rejForm, notes: e.target.value })} />
          </div>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={recordRejection}
          className="mt-3"
        >
          {busy ? 'Recording…' : 'Record rejection'}
        </Button>
        {saved && <p className="mt-2 text-xs font-medium text-[var(--color-accent-deep)]">Defence guidance saved: {saved}</p>}
      </div>

      {registry && (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Community rejection registry</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Rejections recorded</p>
              <p className="text-lg font-bold font-mono text-[var(--color-ink)]">{registry.aggregate.total_recorded}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Money denied</p>
              <p className="text-lg font-bold font-mono text-[var(--color-ink)]">{inr(registry.aggregate.total_amount_denied)}</p>
            </div>
          </div>
          {registry.aggregate.total_recorded > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-[var(--color-ink-2)]">
              {Object.entries(registry.aggregate.by_reason).map(([code, n]) => (
                <li key={code} className="flex justify-between rounded-[var(--radius-sm)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-3 py-1.5">
                  <span>{registry.aggregate.taxonomy[code]?.label ?? code}</span>
                  <span className="font-semibold font-mono">{n}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3.5">
            <p className="text-xs font-semibold text-[var(--color-ink)]">Escalation ladder if denied</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-[var(--color-ink-2)]">
              {registry.escalation.map((e) => (
                <li key={e.level}>
                  <span className="font-semibold">{e.channel}:</span> {e.detail} <span className="text-[var(--color-muted)] font-mono">({e.citation})</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
