'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'

export default function RegisterPage() {
  const { register } = useAuth()
  const router = useRouter()
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function set(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await register(form)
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
