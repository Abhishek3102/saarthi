'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'

type CaseRow = {
  id: string
  patient_name: string
  hospital_name: string
  diagnosis: string
  entry_mode: string
  stage: string
  status: string
  timestamps: Record<string, string>
}

const STAGES = ['READY', 'KNOW', 'REDUCE', 'COVER', 'RECOVER'] as const

const ENTRY_OPTIONS = [
  {
    mode: 'planned',
    title: 'Planned admission',
    desc: 'Surgery or procedure scheduled. Get true cost estimates before agreeing.',
    cta: 'Start READY stage',
  },
  {
    mode: 'at_hospital_now',
    title: 'At the hospital now',
    desc: 'Emergency or admission in progress. Cashless clock, room rent guidance, and immediate gap planning.',
    cta: 'Start KNOW stage',
  },
  {
    mode: 'underpaid',
    title: 'Insurer underpaid us',
    desc: 'Bill settled but deductions look incorrect. Audit itemized deductions and prepare an appeal.',
    cta: 'Start RECOVER stage',
  },
]

export default function DashboardPage() {
  const { user } = useAuth()
  const router = useRouter()
  const { data: cases, mutate } = useSWR<CaseRow[]>('/api/cases', apiFetch)
  const [busy, setBusy] = useState(false)

  async function startCase(mode: string) {
    setBusy(true)
    try {
      const patient = mode === 'planned' ? user?.name || 'Family member' : user?.name || 'Patient'
      const res = await apiFetch<{ id: string }>('/api/cases', {
        method: 'POST',
        body: JSON.stringify({ patient_name: patient, entry_mode: mode }),
      })
      await mutate()
      const dest = mode === 'planned' ? 'upload' : mode === 'at_hospital_now' ? 'hospital' : 'audit'
      router.push(`/case/${res.id}/${dest}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-xl font-bold tracking-tight text-[var(--color-ink)]">
          What is happening, {user?.name.split(' ')[0]}?
        </h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          Select your family&apos;s current situation to begin structured guidance.
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {ENTRY_OPTIONS.map((opt) => (
          <button
            key={opt.mode}
            type="button"
            disabled={busy}
            onClick={() => startCase(opt.mode)}
            className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-4 text-left shadow-[var(--shadow-card)] transition-[transform,border-color] hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] disabled:opacity-50"
          >
            <div>
              <p className="text-sm font-bold text-[var(--color-ink)]">{opt.title}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-muted)]">{opt.desc}</p>
            </div>
            <p className="mt-4 text-xs font-semibold text-[var(--color-accent-deep)]">{opt.cta}</p>
          </button>
        ))}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <Link
          href="/sos"
          className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] transition-[border-color] hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-[var(--color-ink)]">Money SOS</p>
            <span className="rounded-[var(--radius-pill)] bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-2)] border border-[var(--color-rule-subtle)]">
              Urgent funding
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
            Hospital demanding a deposit? Determine the true gap, explore non-debt and low-cost funding options ranked cheapest-first, and execute only upon your explicit approval.
          </p>
          <p className="mt-4 text-xs font-semibold text-[var(--color-accent-deep)]">Open Money SOS</p>
        </Link>

        <Link
          href="/radar"
          className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] transition-[border-color] hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-[var(--color-ink)]">Debt Safety Radar</p>
            <span className="rounded-[var(--radius-pill)] bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-2)] border border-[var(--color-rule-subtle)]">
              Protection
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
            Track all active emergency loans in one place. Monitor concurrent loan limits, receive alert warnings for predatory cycles, and generate RBI 2025 complaint notices if harassment occurs.
          </p>
          <p className="mt-4 text-xs font-semibold text-[var(--color-accent-deep)]">Open Debt Safety Radar</p>
        </Link>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-[var(--color-ink)]">Your active cases</h2>
        {!cases && (
          <div className="animate-pulse rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-5 text-sm text-[var(--color-muted)]">
            Loading cases…
          </div>
        )}
        {cases && cases.length === 0 && (
          <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-rule)] bg-[var(--color-surface-white)] p-6 text-center text-sm text-[var(--color-muted)]">
            No cases started yet. Choose one of the situations above to begin.
          </div>
        )}
        <div className="space-y-2.5">
          {cases?.map((c) => (
            <Link
              key={c.id}
              href={`/case/${c.id}/upload`}
              className="block rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-4 shadow-[var(--shadow-card)] transition-[border-color] hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[var(--color-ink)]">{c.patient_name}</p>
                  <p className="text-xs text-[var(--color-muted)]">
                    {c.hospital_name || 'Hospital unassigned'} · {c.diagnosis || 'Diagnosis unassigned'}
                  </p>
                </div>
                <span className="rounded-[var(--radius-pill)] bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-semibold font-mono text-[var(--color-ink)] border border-[var(--color-accent)]/20">
                  {c.stage}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-1.5">
                {STAGES.map((s) => {
                  const idx = STAGES.indexOf(c.stage as (typeof STAGES)[number])
                  const active = STAGES.indexOf(s) <= idx
                  return (
                    <div
                      key={s}
                      className={`h-1.5 flex-1 rounded-full ${
                        active ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-paper-2)]'
                      }`}
                      title={s}
                    />
                  )
                })}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] font-medium font-mono text-[var(--color-muted)]">
                {STAGES.map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-[var(--radius-card)] bg-[var(--color-ink)] p-5 text-[var(--color-paper)] shadow-[var(--shadow-card)]">
        <p className="text-sm font-bold">The Saarthi standard</p>
        <ul className="mt-2 space-y-1.5 text-xs text-[var(--color-paper-2)]">
          <li>· Every rupee is computed strictly by deterministic rules. AI never estimates arithmetic or final sums.</li>
          <li>· Personal identifiers are masked locally before text is submitted for explanatory analysis.</li>
          <li>· Loans are only considered as a last resort, sized strictly for the verified unfunded remainder.</li>
        </ul>
      </section>
    </div>
  )
}
