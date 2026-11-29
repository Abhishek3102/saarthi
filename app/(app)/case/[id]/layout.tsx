'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import useSWR from 'swr'
import { apiFetch } from '@/lib/api'

export type CaseData = {
  id: string
  patient_name: string
  hospital_name: string
  diagnosis: string
  entry_mode: string
  stage: string
  status: string
  timestamps: Record<string, string>
  documents: Array<{ id: string; doc_type: string; extracted: Record<string, unknown> }>
}

export function useCase(id: string) {
  return useSWR<CaseData>(id ? `/api/cases/${id}` : null, apiFetch)
}

const TABS = [
  { slug: 'upload', label: 'Documents', stage: 'KNOW' },
  { slug: 'estimate', label: 'Estimate', stage: 'REDUCE' },
  { slug: 'hospital', label: 'Hospital clock', stage: 'REDUCE' },
  { slug: 'audit', label: 'Audit & appeal', stage: 'RECOVER' },
  { slug: 'cover', label: 'Fund the gap', stage: 'COVER' },
]

export default function CaseLayout({
  children,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const pathname = usePathname()
  const id = pathname.split('/')[2] || ''
  const { data: caseData } = useCase(id)

  return (
    <div className="space-y-4">
      <div className="rounded-[var(--radius-card)] bg-[var(--color-ink)] p-5 text-[var(--color-paper)] shadow-[var(--shadow-card)]">
        <span className="inline-block rounded-[var(--radius-pill)] bg-[var(--color-ink-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-paper-2)] font-mono">
          Case file
        </span>
        <h1 className="mt-1 text-xl font-bold tracking-tight text-[var(--color-paper)]">
          {caseData?.patient_name ?? 'Loading case…'}
        </h1>
        <p className="mt-0.5 text-xs text-[var(--color-muted)]">
          {caseData?.hospital_name || 'Hospital unassigned'}{caseData?.diagnosis ? ` · ${caseData.diagnosis}` : ''}
        </p>
      </div>

      <nav className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Case journey tabs">
        {TABS.map((t) => {
          const href = `/case/${id}/${t.slug}`
          const active = pathname === href
          return (
            <Link
              key={t.slug}
              href={href}
              className={`whitespace-nowrap rounded-[var(--radius-pill)] px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                active
                  ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                  : 'border border-[var(--color-rule)] bg-[var(--color-surface-white)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]'
              }`}
            >
              {t.label}
            </Link>
          )
        })}
      </nav>

      {children}
    </div>
  )
}
