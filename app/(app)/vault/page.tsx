'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch, inr } from '@/lib/api'

type Member = {
  id: string
  member_name: string
  relation: string
  age: number
  policies: Array<Record<string, unknown>>
  govt_schemes: Array<Record<string, unknown>>
  notes: string
  readiness: { status: 'green' | 'amber' | 'red'; issues: string[]; next_action: string }
}

const STATUS_STYLE: Record<string, string> = {
  green: 'bg-emerald-100 text-emerald-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-rose-100 text-rose-800',
}

export default function VaultPage() {
  const { data: members, mutate } = useSWR<Member[]>('/api/vault/members', apiFetch)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ member_name: '', relation: 'self', age: '' })
  const [busy, setBusy] = useState(false)

  async function addMember(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/api/vault/members', {
        method: 'POST',
        body: JSON.stringify({ member_name: form.member_name, relation: form.relation, age: Number(form.age) || 0 }),
      })
      setForm({ member_name: '', relation: 'self', age: '' })
      setAdding(false)
      await mutate()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Family Cover Vault</h1>
          <p className="mt-1 text-sm text-slate-500">Every policy, scheme and readiness check in one place.</p>
        </div>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="rounded-full bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800"
        >
          {adding ? 'Cancel' : '+ Add member'}
        </button>
      </div>

      {adding && (
        <form onSubmit={addMember} className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="m-name" className="block text-xs font-medium text-slate-600">Name</label>
              <input id="m-name" required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.member_name} onChange={(e) => setForm({ ...form, member_name: e.target.value })} />
            </div>
            <div>
              <label htmlFor="m-rel" className="block text-xs font-medium text-slate-600">Relation</label>
              <select id="m-rel" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })}>
                {['self', 'spouse', 'mother', 'father', 'son', 'daughter', 'other'].map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="m-age" className="block text-xs font-medium text-slate-600">Age</label>
              <input id="m-age" type="number" min={0} max={120} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
            </div>
          </div>
          <button type="submit" disabled={busy} className="mt-3 rounded-full bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Save member'}
          </button>
        </form>
      )}

      {!members && <div className="animate-pulse rounded-2xl bg-white p-4 text-sm text-slate-400">Loading vault…</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        {members?.map((m) => (
          <div key={m.id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-900">{m.member_name}</p>
                <p className="text-xs text-slate-500">{m.relation} · {m.age} yrs</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${STATUS_STYLE[m.readiness.status]}`}>
                {m.readiness.status}
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {m.policies.length === 0 && m.govt_schemes.length === 0 && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">No cover on file. This is the biggest risk in the vault.</p>
              )}
              {m.policies.map((p, i) => (
                <div key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <p className="font-semibold text-slate-800">{String(p.name)}</p>
                  <p className="text-slate-500">
                    SI {inr(Number(p.sum_insured))} · room limit {inr(Number(p.room_rent_limit_per_day))}/day
                    {Number(p.copay_percent) > 0 ? ` · co-pay ${p.copay_percent}%` : ''}
                  </p>
                </div>
              ))}
              {m.govt_schemes.map((s, i) => (
                <div key={i} className="rounded-lg bg-teal-50 px-3 py-2 text-xs">
                  <p className="font-semibold text-teal-800">{String(s.name)}</p>
                  <p className="text-teal-700">Cover {inr(Number(s.cover))} · {String(s.status).replaceAll('_', ' ')}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">Next action</p>
              <p className="mt-0.5 text-xs text-indigo-900">{m.readiness.next_action}</p>
              {m.readiness.issues.length > 0 && (
                <ul className="mt-1 list-inside list-disc text-[11px] text-indigo-700/80">
                  {m.readiness.issues.map((iss, i) => <li key={i}>{iss}</li>)}
                </ul>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
