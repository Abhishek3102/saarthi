'use client'

import { use, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useCase } from '../layout'

type TimerState = {
  label: string
  limit_hours: number
  remaining_seconds: number
  breached: boolean
  warning_15min: boolean
  citation: string
}

function fmt(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export default function HospitalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: caseData, mutate } = useCase(id)
  const [now, setNow] = useState(() => Date.now())
  const [alertMsg, setAlertMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const ts = caseData?.timestamps ?? {}
  const cashlessStart = ts.cashless_req ? new Date(ts.cashless_req).getTime() : null
  const dischargeStart = ts.discharge_req ? new Date(ts.discharge_req).getTime() : null

  function timerFor(start: number | null, limitHours: number, label: string, citation: string): TimerState | null {
    if (!start) return null
    const remaining = (start + limitHours * 3600 * 1000 - now) / 1000
    return {
      label, limit_hours: limitHours, remaining_seconds: remaining,
      breached: remaining <= 0, warning_15min: remaining > 0 && remaining <= 900, citation,
    }
  }

  const cashless = timerFor(cashlessStart, 1, 'Cashless pre-authorisation decision', 'IRDAI circular, May 2024: insurers must decide cashless requests within 1 hour.')
  const discharge = timerFor(dischargeStart, 3, 'Discharge approval', 'IRDAI circular, May 2024: discharge must be approved within 3 hours; delay bed charges fall on the insurer.')

  async function startTimer(type: 'cashless_request' | 'discharge_request') {
    setBusy(true)
    try {
      await apiFetch(`/api/cases/${id}/timers`, { method: 'POST', body: JSON.stringify({ timer_type: type }) })
      await mutate()
    } finally {
      setBusy(false)
    }
  }

  async function sendAlert(type: string) {
    setBusy(true)
    try {
      const res = await apiFetch<{ mode: string; message: string; note?: string }>(`/api/cases/${id}/timers/${type}/alert`, { method: 'POST' })
      setAlertMsg(`${res.mode === 'twilio_live' ? 'SMS sent' : 'Demo SMS (Twilio not configured)'}: ${res.message}`)
    } finally {
      setBusy(false)
    }
  }

  function TimerCard({ t, type }: { t: TimerState | null; type: string }) {
    if (!t) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-semibold text-slate-800">{type === 'cashless' ? 'Cashless decision' : 'Discharge approval'}</p>
          <p className="mt-1 text-xs text-slate-500">Start the clock the moment the hospital raises the request. Saarthi holds the insurer to the IRDAI deadline.</p>
          <button type="button" disabled={busy} onClick={() => startTimer(type === 'cashless' ? 'cashless_request' : 'discharge_request')} className="mt-3 rounded-full bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">
            Start the clock
          </button>
        </div>
      )
    }
    const style = t.breached
      ? 'border-rose-300 bg-rose-50'
      : t.warning_15min
        ? 'border-amber-300 bg-amber-50'
        : 'border-emerald-200 bg-emerald-50'
    return (
      <div className={`rounded-2xl border p-4 ${style}`}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800">{t.label}</p>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${t.breached ? 'bg-rose-600 text-white' : t.warning_15min ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'}`}>
            {t.breached ? 'SLA breached' : t.warning_15min ? '15 min left' : 'on time'}
          </span>
        </div>
        <p className={`mt-2 font-mono text-3xl font-bold tabular-nums ${t.breached ? 'text-rose-700' : t.warning_15min ? 'text-amber-700' : 'text-emerald-700'}`}>
          {fmt(t.remaining_seconds)}
        </p>
        <p className="mt-1 text-[11px] text-slate-500">{t.citation}</p>
        {t.breached && (
          <button type="button" disabled={busy} onClick={() => sendAlert(type === 'cashless' ? 'cashless_request' : 'discharge_request')} className="mt-3 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
            Send the escalation SMS
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">The hospital clock</h2>
        <p className="mt-1 text-xs text-slate-500">
          IRDAI (May 2024): cashless decision within <span className="font-semibold">1 hour</span>, discharge approval within <span className="font-semibold">3 hours</span>. If the insurer is late, the extra bed charges are theirs — not yours.
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <TimerCard t={cashless} type="cashless" />
        <TimerCard t={discharge} type="discharge" />
      </div>

      {alertMsg && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-xs text-indigo-900">
          <p className="font-semibold">Alert dispatched</p>
          <p className="mt-1">{alertMsg}</p>
        </div>
      )}

      <section className="rounded-2xl bg-slate-900 p-4 text-xs text-slate-300">
        <p className="font-semibold text-white">While you wait, do this</p>
        <ul className="mt-2 space-y-1">
          <li>· Ask the billing desk for an itemised estimate — Saarthi&apos;s Estimate tab shows what insurance will actually pay.</li>
          <li>· Photograph every page of the bill and the approval letter into the Documents tab.</li>
          <li>· Note the TPA desk name and time of request — it strengthens any later escalation.</li>
        </ul>
      </section>
    </div>
  )
}
