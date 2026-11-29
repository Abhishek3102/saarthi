'use client'

import { use, useMemo, useState } from 'react'
import { apiFetch, inr, inrFull } from '@/lib/api'
import { useCase } from '../layout'
import { Button } from '@/components/ui/button'

type LineInput = { category: string; description: string; amount: string }

const CATEGORIES = ['room', 'surgery', 'surgeon', 'ot', 'nursing', 'consultation', 'medicines', 'implants', 'devices', 'diagnostics', 'non_payable', 'other']

const DEFAULT_LINES: LineInput[] = [
  { category: 'room', description: 'Room charges', amount: '15000' },
  { category: 'surgery', description: 'Surgery, OT and nursing', amount: '90000' },
  { category: 'medicines', description: 'Medicines, implants and diagnostics', amount: '55000' },
  { category: 'non_payable', description: 'Non-payable consumables', amount: '6000' },
]

type EstimateResult = {
  total_bill: number
  insurer_pays: number
  family_pays: number
  room_rent_excess_percent: number
  line_breakdown: Array<{ category: string; description: string; billed: number; insurer_allowed: number; family_pays: number; basis: string }>
  warnings: string[]
  policy: { sum_insured: number; room_rent_limit_per_day: number; copay_percent: number }
}

export default function EstimatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: caseData } = useCase(id)
  const [room, setRoom] = useState(5000)
  const [days, setDays] = useState(3)
  const [lines, setLines] = useState<LineInput[]>(DEFAULT_LINES)
  const [result, setResult] = useState<EstimateResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const policyLimit = useMemo(() => {
    const doc = caseData?.documents.find((d) => d.doc_type === 'POLICY')
    return Number((doc?.extracted as { room_rent_limit_per_day?: number } | undefined)?.room_rent_limit_per_day) || 3000
  }, [caseData])

  const roomOptions = [2000, 3000, 5000, 8000, 12000]

  async function run() {
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch<EstimateResult>(`/api/cases/${id}/estimate`, {
        method: 'POST',
        body: JSON.stringify({
          room_rent_per_day: room,
          stay_days: days,
          bill_lines: lines
            .filter((l) => l.amount && Number(l.amount) > 0)
            .map((l) => ({ category: l.category, description: l.description, amount: Number(l.amount), quantity: 1 })),
        }),
      })
      setResult(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Calculation failed')
    } finally {
      setBusy(false)
    }
  }

  const field =
    'rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]'

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-base font-bold text-[var(--color-ink)]">Room choice simulator</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          In India, choosing a room above your policy cap triggers proportionate deductions across surgeon, OT, and nursing fees.
        </p>

        <div className="mt-4">
          <label className="text-xs font-semibold text-[var(--color-ink-2)]">
            Policy limit: <span className="font-mono">{inr(policyLimit)}/day</span>. Pick a room rate to estimate its impact:
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {roomOptions.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoom(r)}
                className={`rounded-[var(--radius-pill)] px-3 py-1 text-xs font-semibold font-mono transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                  room === r
                    ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                    : 'border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]'
                }`}
              >
                {inr(r)}/day
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="stay-days" className="text-xs font-semibold text-[var(--color-ink-2)]">Length of stay (days)</label>
          <input
            id="stay-days"
            type="number"
            min={1}
            max={60}
            className={`${field} mt-1 w-24 font-mono block`}
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </div>

        <div className="mt-5">
          <h3 className="text-xs font-bold text-[var(--color-ink)]">Estimated bill line items</h3>
          <div className="mt-2 space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select
                  value={l.category}
                  onChange={(e) => {
                    const next = [...lines]
                    next[i].category = e.target.value
                    setLines(next)
                  }}
                  className={field}
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input
                  type="text"
                  placeholder="Description"
                  value={l.description}
                  onChange={(e) => {
                    const next = [...lines]
                    next[i].description = e.target.value
                    setLines(next)
                  }}
                  className={`${field} flex-1 min-w-[12rem]`}
                />
                <input
                  type="number"
                  placeholder="Amount"
                  value={l.amount}
                  onChange={(e) => {
                    const next = [...lines]
                    next[i].amount = e.target.value
                    setLines(next)
                  }}
                  className={`${field} w-28 font-mono`}
                />
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setLines(lines.filter((_, idx) => idx !== i))}
                >
                  ✕
                </Button>
              </div>
            ))}
          </div>
          <Button
            variant="outline"
            size="xs"
            onClick={() => setLines([...lines, { category: 'other', description: '', amount: '0' }])}
            className="mt-3"
          >
            + Add line item
          </Button>
        </div>

        {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

        <Button
          disabled={busy}
          onClick={run}
          className="mt-5"
        >
          {busy ? 'Calculating…' : 'Calculate room impact'}
        </Button>
      </section>

      {result && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] space-y-4">
          <h3 className="text-base font-bold text-[var(--color-ink)]">Estimated financial outcome</h3>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Total hospital bill</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(result.total_bill)}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
              <p className="text-xs text-[var(--color-muted)]">Estimated insurer share</p>
              <p className="text-base font-bold font-mono text-[var(--color-ink)]">{inr(result.insurer_pays)}</p>
            </div>
            <div className="rounded-[var(--radius-input)] border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] p-3 text-[var(--color-danger-ink)] col-span-2 sm:col-span-1">
              <p className="text-xs">Your out-of-pocket share</p>
              <p className="text-base font-bold font-mono">{inr(result.family_pays)}</p>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div className="rounded-[var(--radius-input)] border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] p-3">
              <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--color-warning-ink)]">
                {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          )}

          <div>
            <h4 className="text-xs font-bold text-[var(--color-ink)] mb-2">Itemized deduction forecast</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-rule-subtle)] text-[var(--color-muted)]">
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Billed</th>
                    <th className="py-2 pr-3">Insurer allows</th>
                    <th className="py-2 pr-3">Family pays</th>
                    <th className="py-2">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule-subtle)]">
                  {result.line_breakdown.map((l, i) => (
                    <tr key={i} className="text-[var(--color-ink-2)]">
                      <td className="py-2 pr-3 font-medium text-[var(--color-ink)]">{l.description}</td>
                      <td className="py-2 pr-3 text-[var(--color-muted)]">{l.category}</td>
                      <td className="py-2 pr-3 font-mono">{inrFull(l.billed)}</td>
                      <td className="py-2 pr-3 font-mono">{inrFull(l.insurer_allowed)}</td>
                      <td className="py-2 pr-3 font-mono font-semibold">{inrFull(l.family_pays)}</td>
                      <td className="py-2 text-[var(--color-muted)]">{l.basis}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
