'use client'

import { use, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useCase } from '../layout'
import { Button } from '@/components/ui/button'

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

  async function triggerAlert(timerType: 'cashless' | 'discharge') {
    setBusy(true)
    try {
      const res = await apiFetch<{ sent: boolean; channel: string; note: string }>(`/api/cases/${id}/timers/${timerType}/alert`, {
        method: 'POST',
      })
      setAlertMsg(`Alert generated: ${res.note}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--color-ink)]">Hospital Clock & IRDAI Timers</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          IRDAI rules mandate 1 hour for cashless approvals and 3 hours for discharge. Track deadlines accurately.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Cashless pre-auth (1 hour)</h2>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Insurer must communicate an initial cashless authorization decision within 60 minutes of request receipt.
          </p>

          {!cashless ? (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => startTimer('cashless_request')}
              className="mt-4"
            >
              Start 1-hour cashless timer
            </Button>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4 text-center">
                <p className="text-xs text-[var(--color-muted)]">Time remaining</p>
                <p className={`text-3xl font-bold font-mono tracking-wider ${cashless.breached ? 'text-[var(--color-danger)]' : 'text-[var(--color-ink)]'}`}>
                  {fmt(cashless.remaining_seconds)}
                </p>
                {cashless.breached && (
                  <p className="mt-1 text-xs font-semibold text-[var(--color-danger-ink)]">Deadline exceeded under IRDAI guidelines</p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => triggerAlert('cashless')}
              >
                Send escalation reminder
              </Button>
            </div>
          )}
        </section>

        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Discharge authorization (3 hours)</h2>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Final discharge approval must arrive within 3 hours. Delayed room or bed charges cannot be billed to the patient.
          </p>

          {!discharge ? (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => startTimer('discharge_request')}
              className="mt-4"
            >
              Start 3-hour discharge timer
            </Button>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4 text-center">
                <p className="text-xs text-[var(--color-muted)]">Time remaining</p>
                <p className={`text-3xl font-bold font-mono tracking-wider ${discharge.breached ? 'text-[var(--color-danger)]' : 'text-[var(--color-ink)]'}`}>
                  {fmt(discharge.remaining_seconds)}
                </p>
                {discharge.breached && (
                  <p className="mt-1 text-xs font-semibold text-[var(--color-danger-ink)]">Discharge delayed beyond regulatory limit</p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => triggerAlert('discharge')}
              >
                Send escalation notice
              </Button>
            </div>
          )}
        </section>
      </div>

      {alertMsg && (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4 text-xs font-medium text-[var(--color-ink)]">
          {alertMsg}
        </div>
      )}
    </div>
  )
}
