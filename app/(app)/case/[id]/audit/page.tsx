'use client'

import { use, useMemo, useState } from 'react'
import { apiFetch, inr } from '@/lib/api'
import { useCase } from '../layout'
import { RejectionShield } from '@/components/rejection-shield'
import { Button } from '@/components/ui/button'

type Deduction = { label: string; category: string; amount: number; insurer_note: string }
type AuditResult = {
  deductions: Array<{ label: string; category: string; amount: number; verdict: string; reason: string }>
  totals: { challengeable: number; valid: number; needs_clarification: number }
}
type AppealResult = { letter: string; ai_mode: string; anchor: { mode: string; commitment_hash: string } }

const VERDICT_STYLE: Record<string, { chip: string; label: string }> = {
  challengeable: { chip: 'border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)]', label: 'Challenge this' },
  valid: { chip: 'border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-muted)]', label: 'Valid deduction' },
  needs_clarification: { chip: 'border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]', label: 'Itemisation required' },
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
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-base font-bold text-[var(--color-ink)]">Deduction audit</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Audit line-item cuts against your policy terms and IRDAI circulars to spot unlawful proportionate reductions.
        </p>

        {deductions.length === 0 ? (
          <p className="mt-4 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 text-xs text-[var(--color-muted)]">
            No deductions parsed yet. Upload a final bill or approval letter in the Documents tab first.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {deductions.map((d, i) => (
              <div key={i} className="flex items-center justify-between rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-[var(--color-ink)]">{d.label}</span>
                  <span className="text-[var(--color-muted)]"> ({d.category})</span>
                </div>
                <span className="font-mono font-bold text-[var(--color-ink)]">{inr(d.amount)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4">
          <label htmlFor="aud-room" className="text-xs font-semibold text-[var(--color-ink-2)]">Actual room rent per day (₹)</label>
          <input
            id="aud-room"
            type="number"
            min={0}
            className="mt-1 block w-32 rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-1.5 font-mono text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
            value={room}
            onChange={(e) => setRoom(Number(e.target.value))}
          />
        </div>

        {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

        <Button
          disabled={busy || deductions.length === 0}
          onClick={runAudit}
          className="mt-5"
        >
          {busy ? 'Auditing deductions…' : 'Audit bill deductions'}
        </Button>
      </section>

      {result && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] space-y-4">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Audit findings</h3>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
            <div className="rounded-[var(--radius-input)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] p-3 text-[var(--color-danger-ink)]">
              <p className="text-xs">Potentially challengeable</p>
              <p className="text-base font-bold font-mono">{inr(result.totals.challengeable)}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Valid under policy</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(result.totals.valid)}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 col-span-2 sm:col-span-1">
              <p className="text-xs text-[var(--color-muted)]">Needs clarification</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(result.totals.needs_clarification)}</p>
            </div>
          </div>

          <div className="space-y-2">
            {result.deductions.map((d, i) => (
              <div key={i} className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ink)]">{d.label}</span>
                  <span className={`rounded-[var(--radius-pill)] border px-2 py-0.5 text-xs font-semibold ${VERDICT_STYLE[d.verdict]?.chip}`}>
                    {VERDICT_STYLE[d.verdict]?.label ?? d.verdict}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[var(--color-ink)]">{inr(d.amount)}</p>
                <p className="mt-1 text-[var(--color-muted)]">{d.reason}</p>
              </div>
            ))}
          </div>

          {result.totals.challengeable > 0 && (
            <Button
              disabled={busy}
              onClick={buildAppeal}
            >
              {busy ? 'Drafting appeal…' : 'Generate formal appeal letter'}
            </Button>
          )}
        </section>
      )}

      {appeal && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Draft appeal letter</h3>
            <Button
              variant="outline"
              size="xs"
              onClick={() => navigator.clipboard?.writeText(appeal.letter)}
            >
              Copy letter
            </Button>
          </div>
          <pre className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4 font-mono text-xs leading-relaxed text-[var(--color-ink)]">
            {appeal.letter}
          </pre>
        </section>
      )}

      <RejectionShield caseId={id} />
    </div>
  )
}
