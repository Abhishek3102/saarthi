'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'

export default function RegisterPage() {
  const { register } = useAuth()
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function doRegister() {
    setBusy(true)
    setError('')
    try {
      await register({ name, email, password, phone: phone || '9999999999' })
      router.push('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed')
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
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-ink)]">Join Saarthi</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">No family fights alone. Start managing healthcare costs safely.</p>
        </div>

        <form
          className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-6 shadow-[var(--shadow-card)]"
          onSubmit={(e) => {
            e.preventDefault()
            doRegister()
          }}
        >
          <label htmlFor="name" className="block text-xs font-semibold text-[var(--color-ink-2)]">Your name</label>
          <input
            id="name"
            type="text"
            required
            autoComplete="name"
            className="mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <label htmlFor="phone" className="mt-4 block text-xs font-semibold text-[var(--color-ink-2)]">Phone number</label>
          <input
            id="phone"
            type="tel"
            autoComplete="tel"
            placeholder="10-digit mobile number"
            className="mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />

          <label htmlFor="email" className="mt-4 block text-xs font-semibold text-[var(--color-ink-2)]">Email</label>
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
            autoComplete="new-password"
            className="mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-sm text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <p className="mt-3 rounded-[var(--radius-sm)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger-ink)]">{error}</p>}

          <Button type="submit" disabled={busy} className="mt-5 w-full">
            {busy ? 'Creating account…' : 'Create account'}
          </Button>

          <p className="mt-4 text-center text-xs text-[var(--color-muted)]">
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-[var(--color-accent-deep)] hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
