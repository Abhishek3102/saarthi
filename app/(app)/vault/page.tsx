'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'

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
  green: 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border border-[var(--color-accent)]/30',
  amber: 'bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)] border border-[var(--color-warning)]/30',
  red: 'bg-[var(--color-danger-soft)] text-[var(--color-danger-ink)] border border-[var(--color-danger)]/30',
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

  const field =
    'mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2'

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--color-ink)]">Family Cover Vault</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Organize all family insurance policies and scheme readiness checks.</p>
        </div>
        <Button size="sm" onClick={() => setAdding((v) => !v)}>
          {adding ? 'Cancel' : 'Add member'}
        </Button>
      </div>

      {adding && (
        <form onSubmit={addMember} className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="m-name" className="block text-xs font-medium text-[var(--color-ink-2)]">Member name</label>
              <input id="m-name" required className={field} value={form.member_name} onChange={(e) => setForm({ ...form, member_name: e.target.value })} />
            </div>
            <div>
              <label htmlFor="m-rel" className="block text-xs font-medium text-[var(--color-ink-2)]">Relation</label>
              <select id="m-rel" className={field} value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })}>
                {['self', 'spouse', 'mother', 'father', 'son', 'daughter', 'other'].map((r) => <option key={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="m-age" className="block text-xs font-medium text-[var(--color-ink-2)]">Age</label>
              <input id="m-age" type="number" min={0} max={120} className={`${field} font-mono`} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
            </div>
          </div>
          <Button type="submit" size="sm" disabled={busy} className="mt-4">
            {busy ? 'Saving…' : 'Save member'}
          </Button>
        </form>
      )}

      <div className="space-y-3">
        {!members && <div className="text-sm text-[var(--color-muted)]">Loading vault…</div>}
        {members?.map((m) => (
          <div key={m.id} className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-base font-bold text-[var(--color-ink)]">{m.member_name}</p>
                <p className="text-xs text-[var(--color-muted)]">{m.relation} · age <span className="font-mono">{m.age}</span></p>
              </div>
              <span className={`rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-semibold font-mono ${STATUS_STYLE[m.readiness.status]}`}>
                {m.readiness.status}
              </span>
            </div>

            {m.readiness.issues.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-[var(--color-ink-2)]">
                {m.readiness.issues.map((iss, i) => (
                  <li key={i}>{iss}</li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-[var(--color-muted)]">
              Next step: <span className="font-medium text-[var(--color-ink)]">{m.readiness.next_action}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
