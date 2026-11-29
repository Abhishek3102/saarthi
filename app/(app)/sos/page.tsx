'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'
import { Button } from '@/components/ui/button'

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
      setError(e instanceof Error ? e.message : 'Could not assess emergency gap.')
    } finally {
      setBusy(false)
    }
  }

  async function executePlan() {
    if (!assess) return
    setBusy(true)
    try {
      const approvals = Object.entries(consent)
        .filter(([, v]) => v === 'yes')
        .map(([k]) => k)
      const res = await apiFetch<ExecuteResponse>('/api/sos/execute', {
        method: 'POST',
        body: JSON.stringify({ plan_id: assess.plan_id, approved_steps: approvals }),
      })
      setExecuted(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Execution failed.')
    } finally {
      setBusy(false)
    }
  }

  const field =
    'mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--color-ink)]">Money SOS</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          When the hospital demands a deposit before treatment, compute the real net gap and prioritize cheapest funding first.
        </p>
      </div>

      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-bold text-[var(--color-ink)]">The immediate situation</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sos-case" className="text-xs font-medium text-[var(--color-ink-2)]">Selected case</label>
            <select
              id="sos-case"
              className={field}
              value={activeCase?.id ?? ''}
              onChange={(e) => setCaseId(e.target.value)}
            >
              {cases?.map((c) => (
                <option key={c.id} value={c.id}>{c.patient_name} · {c.stage}</option>
              ))}
              {!cases?.length && <option value="">No cases yet</option>}
            </select>
          </div>
          <div>
            <label htmlFor="sos-deposit" className="text-xs font-medium text-[var(--color-ink-2)]">Deposit demanded by hospital (₹)</label>
            <input
              id="sos-deposit"
              type="number"
              min={0}
              className={`${field} font-mono`}
              value={form.deposit_demanded}
              onChange={(e) => setForm({ ...form, deposit_demanded: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="sos-approved" className="text-xs font-medium text-[var(--color-ink-2)]">Insurer approved so far (₹, 0 if pending)</label>
            <input
              id="sos-approved"
              type="number"
              min={0}
              className={`${field} font-mono`}
              value={form.insurer_approved}
              onChange={(e) => setForm({ ...form, insurer_approved: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="sos-liquid" className="text-xs font-medium text-[var(--color-ink-2)]">Cash available tonight (₹)</label>
            <input
              id="sos-liquid"
              type="number"
              min={0}
              className={`${field} font-mono`}
              value={form.liquid_funds}
              onChange={(e) => setForm({ ...form, liquid_funds: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="sos-savings" className="text-xs font-medium text-[var(--color-ink-2)]">Family emergency savings (₹, optional)</label>
            <input
              id="sos-savings"
              type="number"
              min={0}
              className={`${field} font-mono`}
              value={form.savings_available}
              onChange={(e) => setForm({ ...form, savings_available: e.target.value })}
            />
          </div>
        </div>

        {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

        <Button
          type="button"
          disabled={busy}
          onClick={pressSos}
          className="mt-5 w-full"
        >
          {busy ? 'Computing the gap…' : 'Compute real gap and funding options'}
        </Button>
      </section>

      {assess && (
        <>
          <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--color-ink)]">Calculated money gap</h2>
              <span className="rounded-[var(--radius-pill)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-ink-2)] border border-[var(--color-rule-subtle)]">
                {assess.persona.label}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">Demanded</p>
                <p className="text-sm font-bold font-mono text-[var(--color-ink)]">{inr(assess.gap.governing_need)}</p>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">Insurer covers</p>
                <p className="text-sm font-bold font-mono text-[var(--color-ink)]">{inr(assess.gap.insurer_approved)}</p>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
                <p className="text-xs text-[var(--color-muted)]">You have</p>
                <p className="text-sm font-bold font-mono text-[var(--color-ink)]">{inr(assess.gap.liquid_funds)}</p>
              </div>
              <div className="rounded-[var(--radius-input)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] p-3 text-[var(--color-danger-ink)]">
                <p className="text-xs">Net gap</p>
                <p className="text-sm font-bold font-mono">{inr(assess.gap.gap)}</p>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--color-muted)]">
              {assess.persona.guidance}
              {assess.persona.drivers.length > 0 && ` Rationale: ${assess.persona.drivers.join('; ')}.`}
            </p>

            {!assess.profile_precise && (
              <p className="mt-3 rounded-[var(--radius-sm)] border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] px-3 py-2 text-xs text-[var(--color-warning-ink)]">
                This plan is based on standard defaults. Share profile details for tailored scheme eligibility.
              </p>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Cheapest money ladder — approve each step</h2>
            {assess.plan.steps.map((s) => (
              <div
                key={s.key}
                className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]"
              >
                <p className="text-sm font-bold text-[var(--color-ink)]">{s.step}. {s.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">{s.detail}</p>
                <p className="mt-2 text-xs font-semibold font-mono text-[var(--color-ink)]">
                  Can fund up to {inr(s.potential)}
                  {s.remaining_after >= 0 && s.step < assess.plan.steps.length && ` · gap after: ${inr(s.remaining_after)}`}
                </p>
                <p className="mt-1 text-xs text-[var(--color-accent-deep)]">{s.action}</p>

                <div className="mt-3 flex items-center gap-2">
                  <label htmlFor={`consent-${s.key}`} className="text-xs font-medium text-[var(--color-ink-2)]">Execute this step?</label>
                  <select
                    id={`consent-${s.key}`}
                    value={consent[s.key] ?? ''}
                    onChange={(e) => setConsent({ ...consent, [s.key]: e.target.value as 'yes' | 'no' })}
                    className="rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-2.5 py-1 text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                  >
                    <option value="">Select choice…</option>
                    <option value="yes">Yes — proceed</option>
                    <option value="no">No — skip step</option>
                  </select>
                </div>
              </div>
            ))}

            <div className="rounded-[var(--radius-card)] bg-[var(--color-ink)] p-4 text-[var(--color-paper)]">
              <p className="text-xs leading-relaxed">
                {assess.plan.loan_needed
                  ? `After applying all eligible non-debt options, ${inr(assess.plan.unfunded_after_plan)} remains. If borrowing, compare by total cost rather than monthly EMI alone.`
                  : 'The recommended plan can fully cover the gap without resorting to commercial loans.'}
              </p>
            </div>

            <Button
              type="button"
              disabled={busy || Object.values(consent).every((v) => v !== 'yes')}
              onClick={executePlan}
              className="w-full"
            >
              {busy ? 'Executing approved steps…' : 'Execute approved steps'}
            </Button>
          </section>
        </>
      )}

      {executed && executed.executed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Generated drafts and next actions</h2>
          {executed.executed.map((e) => (
            <div
              key={e.key}
              className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]"
            >
              <p className="text-sm font-bold text-[var(--color-ink)]">{e.title} · {inr(e.applied)} targeted</p>
              {e.draft && (
                <>
                  <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 font-mono text-xs leading-relaxed text-[var(--color-ink)]">
                    {e.draft}
                  </pre>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => navigator.clipboard?.writeText(e.draft ?? '')}
                    className="mt-2"
                  >
                    Copy draft
                  </Button>
                </>
              )}
            </div>
          ))}
          <p className="text-xs text-[var(--color-muted)]">
            Every approved step is recorded in your audit log under the Privacy tab.
          </p>
        </section>
      )}
    </div>
  )
}
