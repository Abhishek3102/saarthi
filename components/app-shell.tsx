'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { useAuth } from '@/lib/auth'
import { SaathiDrawer } from './saathi-drawer'
import { ProfileGate } from './profile-gate'
import { Button } from '@/components/ui/button'

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/sos', label: 'Money SOS' },
  { href: '/radar', label: 'Debt Radar' },
  { href: '/vault', label: 'Cover Vault' },
  { href: '/explain', label: 'Explain Docs' },
  { href: '/privacy', label: 'Privacy' },
]

export function AppShell({ children }: { children: ReactNode }) {
  const { user, checked, logout } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (checked && !user) router.replace('/login')
  }, [checked, user, router])

  if (!checked || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-paper)]">
        <div className="animate-pulse text-sm text-[var(--color-muted)]">Loading Saarthi…</div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-paper)] text-[var(--color-ink)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-rule)] bg-[var(--color-paper)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-input)] bg-[var(--color-ink)] text-sm font-bold text-[var(--color-paper)]">
              रा
            </span>
            <span className="text-lg font-bold tracking-tight text-[var(--color-ink)]">
              Saarthi
            </span>
          </Link>
          <nav className="ml-4 hidden items-center gap-1 sm:flex" aria-label="Main navigation">
            {NAV.map((item) => {
              const active = pathname === item.href
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-[var(--radius-pill)] px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-semibold'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] hover:bg-[var(--color-paper-2)]'
                  }`}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-[var(--color-muted)] sm:block">{user.name}</span>
            <Button variant="outline" size="sm" onClick={() => logout()}>
              Log out
            </Button>
          </div>
        </div>
        <nav className="flex items-center gap-1 overflow-x-auto border-t border-[var(--color-rule-subtle)] px-4 py-1.5 sm:hidden" aria-label="Mobile navigation">
          {NAV.map((item) => {
            const active = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] font-semibold'
                    : 'text-[var(--color-muted)] hover:bg-[var(--color-paper-2)]'
                }`}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-5">
        <div className="mb-5">
          <ProfileGate />
        </div>
        {children}
      </main>
      <SaathiDrawer />
    </div>
  )
}
