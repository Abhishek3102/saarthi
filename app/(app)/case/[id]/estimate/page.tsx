'use client'

import { use, useMemo, useState } from 'react'
import { apiFetch, inr, inrFull } from '@/lib/api'
import { useCase } from '../layout'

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

  const basisLabel: Record<string, string> = {
    full: 'paid in full',
    room_limit: 'capped at policy room limit',
    proportionate: 'proportionate cut',
    non_payable: 'not payable',
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Choose the room, see the true cost</h2>
        <p className="mt-1 text-xs text-slate-500">
          Policy room limit detected: <span className="font-semibold text-slate-700">{inr(policyLimit)}/day</span>. A costlier room triggers a proportionate cut on linked fees — see it before you commit.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {roomOptions.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoom(r)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                room === r ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              } ${r > policyLimit && room !== r ? 'ring-1 ring-amber-300' : ''}`}
            >
              {inr(r)}/day{r > policyLimit ? ' ⚠' : ''}
            </button>
          ))}
        </div>

        <div className="mt-3">
          <label htmlFor="days" className="text-xs font-medium text-slate-600">Expected stay: {days} day{days > 1 ? 's' : ''}</label>
          <input id="days" type="range" min={1} max={14} value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-1 w-full accent-indigo-700" />
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold text-slate-700">Expected bill lines</p>
          {lines.map((l, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select
                value={l.category}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                aria-label={`Category for line ${i + 1}`}
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c.replaceAll('_', ' ')}</option>)}
              </select>
              <input
                value={l.description}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                aria-label={`Description for line ${i + 1}`}
              />
              <input
                type="number" min={0}
                value={l.amount}
                onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                aria-label={`Amount for line ${i + 1}`}
              />
              <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600" aria-label={`Remove line ${i + 1}`}>✕</button>
            </div>
          ))}
          <button type="button" onClick={() => setLines([...lines, { category: 'other', description: '', amount: '' }])} className="text-xs font-medium text-indigo-700 hover:underline">
            + Add line
          </button>
        </div>

        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button type="button" onClick={run} disabled={busy} className="mt-4 w-full rounded-xl bg-indigo-700 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40">
          {busy ? 'Calculating…' : 'Calculate what insurance really pays'}
        </button>
      </section>

      {result && (
        <section className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-slate-900 p-4 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Total bill</p>
              <p className="mt-1 text-lg font-bold">{inr(result.total_bill)}</p>
            </div>
            <div className="rounded-2xl bg-emerald-600 p-4 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-100">Insurer pays</p>
              <p className="mt-1 text-lg font-bold">{inr(result.insurer_pays)}</p>
            </div>
            <div className="rounded-2xl bg-rose-600 p-4 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-100">Family pays</p>
              <p className="mt-1 text-lg font-bold">{inr(result.family_pays)}</p>
            </div>
          </div>

          {result.room_rent_excess_percent > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <span className="font-bold">Room {inr(room)}/day is {result.room_rent_excess_percent}% above the {inr(result.policy.room_rent_limit_per_day)} limit.</span>{' '}
              That percentage is cut from surgery, surgeon, OT and nursing fees. Medicines, implants and diagnostics are protected.
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2">Line</th>
                  <th className="px-3 py-2 text-right">Billed</th>
                  <th className="px-3 py-2 text-right">Insurer allows</th>
                  <th className="px-3 py-2 text-right">Family pays</th>
                </tr>
              </thead>
              <tbody>
                {result.line_breakdown.map((l, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-800">{l.description || l.category}</p>
                      <p className="text-[10px] text-slate-400">{basisLabel[l.basis] || l.basis}</p>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600">{inr(l.billed)}</td>
                    <td className="px-3 py-2 text-right font-medium text-emerald-700">{inr(l.insurer_allowed)}</td>
                    <td className={`px-3 py-2 text-right font-medium ${l.family_pays > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{inr(l.family_pays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {result.warnings.length > 0 && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-xs text-teal-900">
              {result.warnings.map((w, i) => <p key={i} className="mt-1 first:mt-0">· {w}</p>)}
            </div>
          )}

          <p className="text-center text-[11px] text-slate-400">
            Calculated by Saarthi rules engine v{result.policy ? '2026.11' : ''} · deterministic, unit-tested. Exact: {inrFull(result.family_pays)}
          </p>
        </section>
      )}
    </div>
  )
}
