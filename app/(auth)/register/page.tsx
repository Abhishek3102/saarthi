'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'

export default function RegisterPage() {
  const { register } = useAuth()
  const router = useRouter()
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' })
  const [profile, setProfile] = useState({
    age: '',
    gender: 'prefer_not_to_say',
    family_members: '',
    self_income: '',
    family_income: '',
    income_variable: false,
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function set(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })
  }

  function setProfileField(key: keyof typeof profile) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setProfile({ ...profile, [key]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await register(form)
      // If the user chose to share household details at sign-up, save them
      // immediately so the in-app profile gate does not ask again.
      if (profile.age || profile.self_income || profile.family_income) {
        try {
          await apiFetch('/api/auth/profile', {
            method: 'PATCH',
            body: JSON.stringify({
              shared: true,
              profile: {
                age: Number(profile.age),
                gender: profile.gender,
                family_members: Number(profile.family_members || 1),
                self_income: Number(profile.self_income || 0),
                family_income: Number(profile.family_income || 0),
                income_variable: profile.income_variable,
              },
            }),
          })
        } catch {
          // Non-fatal: the in-app profile gate will offer the same step later.
        }
      }
      router.push('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setBusy(false)
    }
  }

  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-indigo-950 via-indigo-900 to-slate-900">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold text-white">Create your Saarthi account</h1>
          <p className="mt-1 text-sm text-indigo-200">Your family&apos;s cover, ready before the hospital asks.</p>
        </div>
        <form className="rounded-2xl bg-white p-6 shadow-xl" onSubmit={onSubmit}>
          <label htmlFor="name" className="block text-sm font-medium text-slate-700">Your name</label>
          <input id="name" required minLength={2} className={field} value={form.name} onChange={set('name')} />
          <label htmlFor="email" className="mt-4 block text-sm font-medium text-slate-700">Email</label>
          <input id="email" type="email" required autoComplete="email" className={field} value={form.email} onChange={set('email')} />
          <label htmlFor="phone" className="mt-4 block text-sm font-medium text-slate-700">
            Mobile <span className="text-slate-400">(for urgent SLA alerts)</span>
          </label>
          <input id="phone" type="tel" placeholder="+9198…" className={field} value={form.phone} onChange={set('phone')} />
          <label htmlFor="password" className="mt-4 block text-sm font-medium text-slate-700">Password</label>
          <input id="password" type="password" required minLength={8} autoComplete="new-password" className={field} value={form.password} onChange={set('password')} />
          <p className="mt-1 text-xs text-slate-400">Minimum 8 characters. Hashed with bcrypt, never stored in plain text.</p>

          <fieldset className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-indigo-600">Optional · helps tailor suggestions</legend>
            <p className="text-xs text-slate-600">
              Share a few household details so Saarthi can suggest the right schemes, guardrails and loan advice.
              Approximate figures are fine — skip this and Saarthi uses sensible defaults.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="rp-age" className="text-xs font-medium text-slate-700">Your age</label>
                <input id="rp-age" type="number" min={1} max={120} className={field} value={profile.age} onChange={setProfileField('age')} />
              </div>
              <div>
                <label htmlFor="rp-gender" className="text-xs font-medium text-slate-700">Gender</label>
                <select id="rp-gender" className={field} value={profile.gender} onChange={setProfileField('gender')}>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </select>
              </div>
              <div>
                <label htmlFor="rp-family" className="text-xs font-medium text-slate-700">Family members</label>
                <input id="rp-family" type="number" min={1} max={30} className={field} value={profile.family_members} onChange={setProfileField('family_members')} />
              </div>
              <div>
                <label htmlFor="rp-self" className="text-xs font-medium text-slate-700">Approx. your monthly income (₹)</label>
                <input id="rp-self" type="number" min={0} className={field} value={profile.self_income} onChange={setProfileField('self_income')} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="rp-fam-income" className="text-xs font-medium text-slate-700">Approx. all family members&apos; income combined (₹/month)</label>
                <input id="rp-fam-income" type="number" min={0} className={field} value={profile.family_income} onChange={setProfileField('family_income')} />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-2">
                <input type="checkbox" checked={profile.income_variable} onChange={setProfileField('income_variable')} />
                Income is irregular (gig / daily / seasonal)
              </label>
              <p className="text-[11px] leading-relaxed text-slate-400 sm:col-span-2">
                Stored only in your account, used only to tailor suggestions, never shared.
              </p>
            </div>
          </fieldset>

          {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <Button type="submit" disabled={busy} className="mt-5 w-full bg-indigo-700 hover:bg-indigo-800">
            {busy ? 'Creating account…' : 'Create account'}
          </Button>
          <p className="mt-4 text-center text-xs text-slate-500">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-indigo-700 hover:underline">Sign in</Link>
          </p>
        </form>
      </div>
    </div>
  )
}
