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
    <div className="flex min-h-screen flex-col bg-[var(--color-paper)]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[var(--radius-input)] bg-[var(--color-ink)] text-xl font-bold text-[var(--color-paper)]">
            रा
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-ink)]">Saarthi</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">From admission to the last EMI: no money surprises.</p>
        </div>

        <form
          className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-6 shadow-[var(--shadow-card)]"
          onSubmit={(e) => {
            e.preventDefault()
            doLogin(email, password)
          }}
        >
          <label htmlFor="email" className="block text-xs font-semibold text-[var(--color-ink-2)]">Email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            className="mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label htmlFor="password" className="mt-4 block text-xs font-semibold text-[var(--color-ink-2)]">Password</label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            className="mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger-ink)]">{error}</p>}

          <Button type="submit" disabled={busy} className="mt-5 w-full">
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>

          <p className="mt-4 text-center text-xs text-[var(--color-muted)]">
            New to Saarthi?{' '}
            <Link href="/register" className="font-semibold text-[var(--color-accent-deep)] hover:underline">
              Create an account
            </Link>
          </p>
        </form>

        <div className="mt-6 rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4">
          <p className="text-xs font-semibold text-[var(--color-ink-2)]">Demo personas for evaluation</p>
          <div className="mt-2 space-y-2">
            {DEMO_PERSONAS.map((p) => (
              <button
                key={p.email}
                type="button"
                disabled={busy}
                onClick={() => doLogin(p.email, 'saarthi-demo')}
                className="flex w-full items-center justify-between rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] px-3 py-2.5 text-left transition-colors hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] disabled:opacity-50"
              >
                <div>
                  <span className="block text-sm font-semibold text-[var(--color-ink)]">{p.name}</span>
                  <span className="block text-xs text-[var(--color-muted)]">{p.tag}</span>
                </div>
                <span className="text-xs font-semibold text-[var(--color-accent-deep)]">Sign in</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
