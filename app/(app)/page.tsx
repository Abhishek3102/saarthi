'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'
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
    desc: 'Surgery or procedure scheduled. Get the true cost before you say yes.',
    cta: 'Start READY',
    accent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    mode: 'at_hospital_now',
    title: 'At the hospital now',
    desc: 'Emergency or admission happening. Cashless clock, room choice, gap plan — fast.',
    cta: 'Start KNOW',
    accent: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    mode: 'underpaid',
    title: 'Insurer underpaid us',
    desc: 'Bill settled but deductions look wrong. Audit every rupee and recover it.',
    cta: 'Start RECOVER',
    accent: 'bg-rose-50 text-rose-800 border-rose-200',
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
        <h1 className="text-xl font-bold text-slate-900">What&apos;s happening, {user?.name.split(' ')[0]}?</h1>
        <p className="mt-1 text-sm text-slate-500">Pick the situation. Saarthi takes it from there.</p>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {ENTRY_OPTIONS.map((opt) => (
          <button
            key={opt.mode}
            type="button"
            disabled={busy}
            onClick={() => startCase(opt.mode)}
            className={`rounded-2xl border p-4 text-left transition-shadow hover:shadow-md disabled:opacity-50 ${opt.accent}`}
          >
            <p className="text-sm font-semibold">{opt.title}</p>
            <p className="mt-1 text-xs leading-relaxed opacity-80">{opt.desc}</p>
            <p className="mt-3 text-xs font-bold">{opt.cta} →</p>
          </button>
        ))}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <Link
          href="/sos"
          className="rounded-2xl bg-gradient-to-br from-rose-600 to-rose-800 p-4 text-white transition-shadow hover:shadow-md"
        >
          <p className="text-sm font-bold">Money SOS</p>
          <p className="mt-1 text-xs leading-relaxed text-rose-100">
            Hospital demanding a deposit tonight? One press: real money gap, every option ranked cheapest-first,
            executed only on your approval.
          </p>
          <p className="mt-3 text-xs font-bold">Open Money SOS →</p>
        </Link>
        <Link
          href="/radar"
          className="rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 p-4 text-white transition-shadow hover:shadow-md"
        >
          <p className="text-sm font-bold">Debt Safety Radar</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            Every app loan on one screen. Concurrent-loan guardrails, refinancing-chain alerts, cost ceilings and an
            RBI-2025 grievance letter when recovery turns ugly.
          </p>
          <p className="mt-3 text-xs font-bold">Open the radar →</p>
        </Link>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Your cases</h2>
        {!cases && <div className="animate-pulse rounded-2xl bg-white p-4 text-sm text-slate-400">Loading cases…</div>}
        {cases && cases.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            No cases yet. Start one above — or log in as a demo persona to see a full journey.
          </div>
        )}
        <div className="space-y-2">
          {cases?.map((c) => (
            <Link
              key={c.id}
              href={`/case/${c.id}/upload`}
              className="block rounded-2xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{c.patient_name}</p>
                  <p className="text-xs text-slate-500">{c.hospital_name || 'Hospital not set'} · {c.diagnosis || 'Diagnosis not set'}</p>
                </div>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">{c.stage}</span>
              </div>
              <div className="mt-3 flex items-center gap-1">
                {STAGES.map((s) => {
                  const idx = STAGES.indexOf(c.stage as (typeof STAGES)[number])
                  const active = STAGES.indexOf(s) <= idx
                  return (
                    <div key={s} className={`h-1.5 flex-1 rounded-full ${active ? 'bg-indigo-600' : 'bg-slate-100'}`} title={s} />
                  )
                })}
              </div>
              <div className="mt-1.5 flex justify-between text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {STAGES.map((s) => <span key={s}>{s}</span>)}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-gradient-to-br from-indigo-700 to-indigo-900 p-5 text-white">
        <p className="text-sm font-semibold">The Saarthi promise</p>
        <ul className="mt-2 space-y-1.5 text-xs text-indigo-100">
          <li>· Every rupee is calculated by a tested rules engine — the AI never does math.</li>
          <li>· Documents are masked before anything leaves your vault.</li>
          <li>· Loans are the last rung, only for the exact unfunded remainder.</li>
        </ul>
      </section>
    </div>
  )
}
