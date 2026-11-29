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
  { href: '/privacy', label: 'Privacy' },
]

export function AppShell({ children }: { children: ReactNode }) {
  const { user, checked, logout } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    // Redirect only after a fresh session check completed — a stale cached
    // null (e.g. right after login) must not bounce the user back here.
    if (checked && !user) router.replace('/login')
  }, [checked, user, router])

  if (!checked || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="animate-pulse text-sm text-slate-500">Loading Saarthi…</div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-sm font-bold text-white">रा</span>
            <span className="text-lg font-semibold tracking-tight text-slate-900">Saarthi</span>
          </Link>
          <nav className="ml-4 hidden items-center gap-1 sm:flex">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  pathname === item.href ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-slate-500 sm:block">{user.name}</span>
            <Button variant="outline" size="sm" onClick={() => logout()}>
              Log out
            </Button>
          </div>
        </div>
        <nav className="flex items-center gap-1 border-t border-slate-100 px-4 py-1.5 sm:hidden">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                pathname === item.href ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-5">
        <div className="mb-5"><ProfileGate /></div>
        {children}
      </main>
      <SaathiDrawer />
    </div>
  )
}
