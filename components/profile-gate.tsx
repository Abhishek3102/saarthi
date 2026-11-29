'use client'

import { useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'

export function ProfileGate() {
  const { user, refresh } = useAuth()
  const [choice, setChoice] = useState<'' | 'yes' | 'no'>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    age: '',
    gender: 'prefer_not_to_say',
    family_members: '',
    self_income: '',
    family_income: '',
    income_variable: false,
  })

  if (!user || user.profile_shared) return null

  async function save(shared: boolean) {
    setBusy(true)
    setError('')
    try {
      const body: Record<string, unknown> = { shared }
      if (shared) {
        body.profile = {
          age: Number(form.age),
          gender: form.gender,
          family_members: Number(form.family_members || 1),
          self_income: Number(form.self_income || 0),
          family_income: Number(form.family_income || 0),
          income_variable: form.income_variable,
        }
      }
      await apiFetch('/api/auth/profile', { method: 'PATCH', body: JSON.stringify(body) })
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const field =
    'mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2'

  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
      <span className="inline-block rounded-[var(--radius-pill)] bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
        Optional · 30 seconds
      </span>
      <h2 className="mt-2 text-base font-bold text-[var(--color-ink)]">Would you like precise suggestions for your family?</h2>
      <p className="mt-1 text-sm text-[var(--color-muted)]">
        Saarthi tailors assistance to your family&apos;s real situation: eligible schemes, loan safety ceilings, and room rent advice. If you prefer not to share, standard defaults will be used.
      </p>

      <label htmlFor="profile-choice" className="mt-3 block text-xs font-semibold text-[var(--color-ink-2)]">
        Your choice
      </label>
      <select
        id="profile-choice"
        value={choice}
        onChange={(e) => setChoice(e.target.value as '' | 'yes' | 'no')}
        className="mt-1 w-full max-w-xs rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
      >
        <option value="">Choose…</option>
        <option value="yes">Yes — share key details for accuracy</option>
        <option value="no">No thanks — use standard defaults</option>
      </select>

      {choice === 'yes' && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pg-age" className="text-xs font-medium text-[var(--color-ink-2)]">Your age</label>
            <input id="pg-age" type="number" min={1} max={120} className={field} value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pg-gender" className="text-xs font-medium text-[var(--color-ink-2)]">Gender</label>
            <select id="pg-gender" className={field} value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label htmlFor="pg-family" className="text-xs font-medium text-[var(--color-ink-2)]">Family members</label>
            <input id="pg-family" type="number" min={1} max={30} className={field} value={form.family_members}
              onChange={(e) => setForm({ ...form, family_members: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pg-self" className="text-xs font-medium text-[var(--color-ink-2)]">Monthly income (₹)</label>
            <input id="pg-self" type="number" min={0} className={field} value={form.self_income}
              onChange={(e) => setForm({ ...form, self_income: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pg-fam-income" className="text-xs font-medium text-[var(--color-ink-2)]">Total family income (₹/month)</label>
            <input id="pg-fam-income" type="number" min={0} className={field} value={form.family_income}
              onChange={(e) => setForm({ ...form, family_income: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 pb-1 text-xs text-[var(--color-ink-2)]">
            <input type="checkbox" checked={form.income_variable}
              onChange={(e) => setForm({ ...form, income_variable: e.target.checked })}
              className="rounded border-[var(--color-rule)] accent-[var(--color-accent)]" />
            Income is irregular (gig, daily, or seasonal)
          </label>
          <p className="text-xs text-[var(--color-muted)] sm:col-span-2">
            Approximate figures are fine. Kept strictly private in your account and never shared externally.
          </p>
          <div className="flex gap-2 sm:col-span-2 mt-1">
            <Button size="sm" disabled={busy} onClick={() => save(true)}>
              {busy ? 'Saving…' : 'Save profile'}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(false)}>
              Skip for now
            </Button>
          </div>
        </div>
      )}

      {choice === 'no' && (
        <div className="mt-4 flex items-center gap-3">
          <p className="text-xs text-[var(--color-muted)]">Defaults will be used. You can always update this later.</p>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => save(false)}>
            {busy ? 'Saving…' : 'Confirm'}
          </Button>
        </div>
      )}

      {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}
    </section>
  )
}
