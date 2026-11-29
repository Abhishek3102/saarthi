'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'

type LogRow = {
  id: string
  action: string
  case_id: string
  purpose: string
  fields_shared: string[]
  consent_timestamp: string
  current_hash: string
  sepolia_tx_hash: string
}

type Consent = { id: string; purpose: string; granted: boolean; granted_at: string; revoked_at: string | null }

export default function PrivacyPage() {
  const { data: logs, mutate: mutateLogs } = useSWR<LogRow[]>('/api/privacy/logs', apiFetch)
  const { data: consents, mutate: mutateConsents } = useSWR<Consent[]>('/api/privacy/consents', apiFetch)
  const { data: ai } = useSWR<{ gateway_configured: boolean; policy: string }>('/api/privacy/ai-calls', apiFetch)
  const [wiping, setWiping] = useState(false)
  const [confirm, setConfirm] = useState('')

  async function wipe() {
    setWiping(true)
    try {
      await apiFetch('/api/privacy/wipe', { method: 'POST' })
      await Promise.all([mutateLogs(), mutateConsents()])
      window.location.href = '/'
    } finally {
      setWiping(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--color-ink)]">Privacy Control Centre</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          Audit every field processed, review cryptographic commitments, and revoke consent or wipe data anytime.
        </p>
      </div>

      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-bold text-[var(--color-ink)]">How Saarthi protects your data</h2>
        <ul className="mt-2.5 space-y-1.5 text-xs text-[var(--color-ink-2)]">
          <li>· Aadhaar, PAN, phone numbers, policy IDs, and patient names are masked <span className="font-semibold text-[var(--color-ink)]">before</span> external AI calls.</li>
          <li>· AI models assist with explanatory text only; authoritative amounts and rules are calculated by deterministic Python code.</li>
          <li>· Every disclosure is logged with a SHA-256 commitment hash and optional Ethereum Sepolia anchor.</li>
          <li>· Data wipe: deletes cases, child records, and audit logs associated with your profile.</li>
        </ul>
        {ai && (
          <p className="mt-3 rounded-[var(--radius-sm)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-muted)]">
            AI Service: {ai.gateway_configured ? 'connected' : 'not configured (sample fallback active)'} · {ai.policy}
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-[var(--color-ink)]">Active consent grants</h2>
        <div className="space-y-2">
          {consents?.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-4 py-3 shadow-[var(--shadow-card)]">
              <div>
                <p className="text-sm font-semibold text-[var(--color-ink)]">{c.purpose}</p>
                <p className="text-xs text-[var(--color-muted)] font-mono">{new Date(c.granted_at).toLocaleString('en-IN')}</p>
              </div>
              {c.granted ? (
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={async () => {
                    await apiFetch('/api/privacy/consents', { method: 'POST', body: JSON.stringify({ purpose: c.purpose, granted: false }) })
                    await mutateConsents()
                  }}
                >
                  Revoke
                </Button>
              ) : (
                <span className="text-xs text-[var(--color-muted)]">Revoked</span>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-[var(--color-ink)]">Audit trail</h2>
        <div className="space-y-2">
          {logs?.map((l) => (
            <div key={l.id} className="rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-4 text-xs shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--color-ink)]">{l.action}</span>
                <span className="text-[var(--color-muted)] font-mono">{new Date(l.consent_timestamp).toLocaleString('en-IN')}</span>
              </div>
              <p className="mt-1 text-[var(--color-ink-2)]">Purpose: {l.purpose}</p>
              {l.fields_shared.length > 0 && (
                <p className="mt-0.5 text-[var(--color-muted)]">Fields: {l.fields_shared.join(', ')}</p>
              )}
              <p className="mt-1 text-[11px] font-mono text-[var(--color-muted)] truncate">SHA-256: {l.current_hash}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[var(--radius-card)] border border-[var(--color-danger)]/30 bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-bold text-[var(--color-danger-ink)]">Erase stored case data</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Permanently wipes your cases, documents, calculations, and privacy audit logs. Account credentials remain active.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            placeholder="Type 'DELETE' to confirm"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="rounded-[var(--radius-input)] border border-[var(--color-rule)] px-3 py-1.5 text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          />
          <Button
            variant="destructive"
            size="sm"
            disabled={confirm !== 'DELETE' || wiping}
            onClick={wipe}
          >
            {wiping ? 'Wiping…' : 'Wipe data'}
          </Button>
        </div>
      </section>
    </div>
  )
}
