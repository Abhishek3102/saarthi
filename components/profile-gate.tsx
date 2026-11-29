'use client'

import { useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'

/**
 * The polite precision-profile gate.
 *
 * Before asking anything personal, the user gets a clear choice: share a few
 * details for precise, accurate suggestions — or skip. Nothing is required to
 * use Saarthi; the profile only sharpens the persona engine behind Money SOS
 * and the Debt Safety Radar.
 */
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
    'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

  return (
    <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-indigo-600">Optional · takes 30 seconds</p>
      <h2 className="mt-1 text-base font-bold text-slate-900">Would you like precise, accurate suggestions?</h2>
      <p className="mt-1 text-sm text-slate-600">
        Saarthi can tailor every recommendation to your family&apos;s real situation — the right schemes, the right
        guardrails, the right loan advice. If you&apos;re comfortable sharing a few details, it helps a lot. If not,
        Saarthi still works fully with sensible defaults.
      </p>

      <label htmlFor="profile-choice" className="mt-3 block text-xs font-semibold text-slate-700">
        Your choice
      </label>
      <select
        id="profile-choice"
        value={choice}
        onChange={(e) => setChoice(e.target.value as '' | 'yes' | 'no')}
        className="mt-1 w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      >
        <option value="">Choose…</option>
        <option value="yes">Yes — I want precise suggestions (I&apos;ll share a few details)</option>
        <option value="no">No thanks — use sensible defaults for now</option>
      </select>

      {choice === 'yes' && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pg-age" className="text-xs font-medium text-slate-700">Your age</label>
            <input id="pg-age" type="number" min={1} max={120} className={field} value={form.age}
              onChange={(e) => setForm({ ...form, age: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pg-gender" className="text-xs font-medium text-slate-700">Gender</label>
            <select id="pg-gender" className={field} value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label htmlFor="pg-family" className="text-xs font-medium text-slate-700">Family members</label>
            <input id="pg-family" type="number" min={1} max={30} className={field} value={form.family_members}
              onChange={(e) => setForm({ ...form, family_members: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pg-self" className="text-xs font-medium text-slate-700">Approx. your monthly income (₹)</label>
            <input id="pg-self" type="number" min={0} className={field} value={form.self_income}
              onChange={(e) => setForm({ ...form, self_income: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pg-fam-income" className="text-xs font-medium text-slate-700">Approx. all family members&apos; income combined (₹/month)</label>
            <input id="pg-fam-income" type="number" min={0} className={field} value={form.family_income}
              onChange={(e) => setForm({ ...form, family_income: e.target.value })} />
          </div>
          <label className="flex items-end gap-2 pb-2 text-xs text-slate-600">
            <input type="checkbox" checked={form.income_variable}
              onChange={(e) => setForm({ ...form, income_variable: e.target.checked })} />
            Income is irregular (gig / daily / seasonal)
          </label>
          <p className="text-[11px] leading-relaxed text-slate-400 sm:col-span-2">
            Approximate figures are fine. Stored only in your account, used only to tailor suggestions, never shared.
          </p>
        </div>
      )}

      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      <div className="mt-4 flex gap-2">
        {choice === 'yes' && (
          <button type="button" disabled={busy || !form.age}
            onClick={() => save(true)}
            className="rounded-full bg-indigo-700 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40">
            {busy ? 'Saving…' : 'Save & get precise suggestions'}
          </button>
        )}
        {choice === 'no' && (
          <button type="button" disabled={busy} onClick={() => save(false)}
            className="rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Continue with defaults
          </button>
        )}
      </div>
    </section>
  )
}
