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
  params,
}: {
  children: React.ReactNode
  params: Promise<{ id: string }>
}) {
  const pathname = usePathname()
  // Next 16: params is a promise in server components; in client layout we
  // read the id from the pathname instead to keep this component simple.
  const id = pathname.split('/')[2] || ''
  const { data: caseData } = useCase(id)

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-indigo-700 to-indigo-900 p-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Case</p>
        <h1 className="mt-0.5 text-xl font-bold">{caseData?.patient_name ?? 'Loading…'}</h1>
        <p className="mt-0.5 text-xs text-indigo-200">
          {caseData?.hospital_name || 'Hospital not set'}{caseData?.diagnosis ? ` · ${caseData.diagnosis}` : ''}
        </p>
      </div>

      <nav className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Case stages">
        {TABS.map((t) => {
          const href = `/case/${id}/${t.slug}`
          const active = pathname === href
          return (
            <Link
              key={t.slug}
              href={href}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active ? 'bg-indigo-700 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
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
