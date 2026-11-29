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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Privacy Control Centre</h1>
        <p className="mt-1 text-sm text-slate-500">See every field that left your vault, when, and why. Revoke or wipe anytime.</p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">How Saarthi handles your data</h2>
        <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
          <li>· Aadhaar, PAN, phone, email, policy numbers and names are masked <span className="font-semibold">before</span> any AI call.</li>
          <li>· The AI reads only redacted text and only to explain — all amounts come from the tested rules engine.</li>
          <li>· Every disclosure is logged with a SHA-256 commitment; anchors go to Ethereum Sepolia when configured.</li>
          <li>· Delete-on-request (DPDP): one button wipes all cases, documents and logs.</li>
        </ul>
        {ai && (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            Google Gemini: {ai.gateway_configured ? 'connected' : 'not configured (sample fallback active)'} · {ai.policy}
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Consent grants</h2>
        <div className="space-y-2">
          {consents?.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div>
                <p className="text-sm font-medium text-slate-800">{c.purpose}</p>
                <p className="text-xs text-slate-400">{new Date(c.granted_at).toLocaleString('en-IN')}</p>
              </div>
              {c.granted ? (
                <button
                  type="button"
                  className="rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  onClick={async () => {
                    await apiFetch('/api/privacy/consents', { method: 'POST', body: JSON.stringify({ purpose: c.purpose, granted: false }) })
                    await mutateConsents()
                  }}
                >
                  Revoke
                </button>
              ) : (
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500">Revoked</span>
              )}
            </div>
          ))}
          {consents && consents.length === 0 && <p className="text-sm text-slate-400">No consents recorded yet.</p>}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Disclosure audit trail</h2>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {logs && logs.length === 0 && <p className="p-4 text-sm text-slate-400">Nothing has been shared yet.</p>}
          {logs?.map((l) => (
            <div key={l.id} className="border-b border-slate-100 px-4 py-3 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">{l.action.replaceAll('_', ' ')}</p>
                <span className="text-[11px] text-slate-400">{new Date(l.consent_timestamp).toLocaleString('en-IN')}</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">Purpose: {l.purpose}</p>
              {l.fields_shared.length > 0 && (
                <p className="mt-1 text-xs text-amber-700">Fields shared: {l.fields_shared.join(', ')}</p>
              )}
              {l.current_hash && (
                <p className="mt-1 break-all font-mono text-[10px] text-slate-400">
                  commitment {l.current_hash.slice(0, 24)}…{l.sepolia_tx_hash ? ` · sepolia ${l.sepolia_tx_hash.slice(0, 14)}…` : ' · demo anchor'}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
        <h2 className="text-sm font-semibold text-rose-900">Delete everything</h2>
        <p className="mt-1 text-xs text-rose-700">Removes all cases, documents, calculations and audit logs for your account. This cannot be undone.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder='Type "DELETE" to confirm'
            className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm"
            aria-label="Type DELETE to confirm"
          />
          <Button variant="destructive" disabled={confirm !== 'DELETE' || wiping} onClick={wipe}>
            {wiping ? 'Deleting…' : 'Wipe my data'}
          </Button>
        </div>
      </section>
    </div>
  )
}
