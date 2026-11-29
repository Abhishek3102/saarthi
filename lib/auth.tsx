'use client'

import useSWR from 'swr'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { apiFetch, ApiError } from './api'

export type SaarthiUser = {
  id: string
  name: string
  email: string
  phone: string
  preferred_lang: string
  role: string
  is_seeded: boolean
  profile_shared: boolean
}

type AuthState = {
  user: SaarthiUser | null
  isLoading: boolean
  /** True once at least one fresh /auth/me check has completed this mount. */
  checked: boolean
  refresh: () => void
  login: (email: string, password: string) => Promise<void>
  register: (data: { name: string; email: string; phone: string; password: string; preferred_lang?: string; role?: string }) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [checked, setChecked] = useState(false)

  const fetcher = useCallback((url: string) => {
    return apiFetch<SaarthiUser | { user: SaarthiUser }>(url)
      .then((d) => {
        setChecked(true)
        // /auth/me returns the bare user; login/register return {user}
        return 'user' in (d as object) ? (d as { user: SaarthiUser }) : { user: d as SaarthiUser }
      })
      .catch((e) => {
        setChecked(true)
        if (e instanceof ApiError && e.status === 401) return null
        throw e
      })
  }, [])

  const { data, isLoading, mutate } = useSWR<{ user: SaarthiUser } | null>('/api/auth/me', fetcher, {
    revalidateOnMount: true,
  })

  const user = data?.user ?? null

  const value: AuthState = {
    user,
    isLoading,
    checked,
    refresh: () => mutate(),
    login: async (email, password) => {
      await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
      await mutate()
    },
    register: async (payload) => {
      await apiFetch('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) })
      await mutate()
    },
    logout: async () => {
      await apiFetch('/api/auth/logout', { method: 'POST' })
      await mutate()
      router.push('/login')
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
