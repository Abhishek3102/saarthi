'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'

const DEMO_PERSONAS = [
  { email: 'rajesh.demo@saarthi.in', name: 'Rajesh Sharma', tag: 'Sunita: underpaid claim, recovering' },
  { email: 'kavita.demo@saarthi.in', name: 'Kavita Rao', tag: 'Rameshwar: at hospital right now' },
  { email: 'imran.demo@saarthi.in', name: 'Imran Khan', tag: 'No insurance, funding the gap' },
]

export default function LoginPage() {
  const { login } = useAuth()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function doLogin(em: string, pw: string) {
    setBusy(true)
    setError('')
    try {
      await login(em, pw)
      router.push('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-indigo-950 via-indigo-900 to-slate-900">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-2xl font-bold text-white backdrop-blur">रा</span>
          <h1 className="text-2xl font-bold text-white">Saarthi</h1>
          <p className="mt-1 text-sm text-indigo-200">From admission to the last EMI — no money surprises.</p>
        </div>

        <form
          className="rounded-2xl bg-white p-6 shadow-xl"
          onSubmit={(e) => {
            e.preventDefault()
            doLogin(email, password)
          }}
        >
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">Email</label>
          <input
            id="email" type="email" required autoComplete="email"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            value={email} onChange={(e) => setEmail(e.target.value)}
          />
          <label htmlFor="password" className="mt-4 block text-sm font-medium text-slate-700">Password</label>
          <input
            id="password" type="password" required autoComplete="current-password"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            value={password} onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <Button type="submit" disabled={busy} className="mt-5 w-full bg-indigo-700 hover:bg-indigo-800">
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="mt-4 text-center text-xs text-slate-500">
            New to Saarthi?{' '}
            <Link href="/register" className="font-medium text-indigo-700 hover:underline">Create an account</Link>
          </p>
        </form>

        <div className="mt-6 rounded-2xl bg-white/10 p-4 backdrop-blur">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-200">Try the demo personas</p>
          <div className="mt-2 space-y-2">
            {DEMO_PERSONAS.map((p) => (
              <button
                key={p.email}
                type="button"
                disabled={busy}
                onClick={() => doLogin(p.email, 'saarthi-demo')}
                className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3 py-2.5 text-left transition-colors hover:bg-white/20 disabled:opacity-50"
              >
                <span>
                  <span className="block text-sm font-medium text-white">{p.name}</span>
                  <span className="block text-xs text-indigo-200">{p.tag}</span>
                </span>
                <span className="text-xs font-semibold text-indigo-200">Sign in →</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
