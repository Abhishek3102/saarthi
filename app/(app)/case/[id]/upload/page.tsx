'use client'

import { use, useState } from 'react'
import { apiFetch, inr } from '@/lib/api'
import { useCase } from '../layout'

const SAMPLE_POLICY = `SAMPLE POLICY DOCUMENT (paste your own policy text here)
Niva Bupa Retail Health Policy - Policy No. POL-4471902
Insured: Sunita Sharma | Sum Insured: Rs 5,00,000
Page 4, Section 3.2: "Room rent shall be capped at Rs 3,000 per day. Where room rent
exceeds the applicable limit, associated medical charges including surgeon, operation
theatre and nursing charges shall be payable proportionately."
Page 5, Section 3.4: "Expenses on medicines, implants, devices and diagnostics shall
not be subject to proportionate deduction on account of room rent."
Page 6: Co-pay: Nil. Contact: claims@niva-sample.example | Phone: 9876543210`

const SAMPLE_BILL = `SAMPLE FINAL BILL (paste your own bill text here)
Citycare Hospital, Mumbai | Patient: Sunita Sharma | UHID: UHID-88213
Room: Single Private Rs 5,000/day x 3 days = Rs 15,000
Surgery, OT and nursing charges: Rs 90,000
Medicines, implants and diagnostics: Rs 55,000
Non-payable items (gloves, cotton, registration): Rs 6,000
GRAND TOTAL: Rs 1,66,000
Insurer approved Rs 96,000. Deductions: room rent above limit Rs 6,000;
40% proportionate deduction on surgery/nursing Rs 36,000; 40% proportionate
deduction on medicines/implants Rs 22,000; non-payables Rs 6,000.`

type UploadResult = {
  id: string
  doc_type: string
  masked_fields: Array<{ field_type: string; label: string; preview: string }>
  extracted: Record<string, unknown>
  doc_sha256: string
  anchor: { mode: string; commitment_hash: string; explorer_url: string; note?: string }
  ai_mode: string
}

const DOC_TYPES = [
  { key: 'POLICY', label: 'Policy document', sample: SAMPLE_POLICY, hint: 'Sum insured, room limits, co-pay, waiting periods.' },
  { key: 'ESTIMATE', label: 'Cost estimate', sample: SAMPLE_BILL, hint: 'Hospital estimate before admission.' },
  { key: 'FINAL_BILL', label: 'Final bill', sample: SAMPLE_BILL, hint: 'Line items and insurer deductions.' },
  { key: 'APPROVAL_LETTER', label: 'Approval letter', sample: SAMPLE_BILL, hint: 'What the insurer actually approved.' },
]

export default function UploadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: caseData, mutate } = useCase(id)
  const [docType, setDocType] = useState('POLICY')
  const [text, setText] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<UploadResult | null>(null)

  const active = DOC_TYPES.find((d) => d.key === docType)!

  async function upload() {
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch<UploadResult>(`/api/cases/${id}/documents`, {
        method: 'POST',
        body: JSON.stringify({ doc_type: docType, text, consent_purpose: 'estimate-and-checks' }),
      })
      setResult(res)
      setText('')
      await mutate()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  const extracted = result?.extracted ?? {}

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Add a document</h2>
        <p className="mt-1 text-xs text-slate-500">
          Paste or photograph text. Saarthi masks every personal identifier <span className="font-semibold">before</span> the AI sees it.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {DOC_TYPES.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => { setDocType(d.key); setResult(null) }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                docType === d.key ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">{active.hint}</p>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          placeholder="Paste document text here…"
          className="mt-3 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs outline-none focus:border-indigo-500"
          aria-label="Document text"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setText(active.sample)} className="text-xs font-medium text-indigo-700 hover:underline">
            Load sample {active.label.toLowerCase()} text
          </button>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="h-4 w-4 rounded" />
            I consent to processing for estimates &amp; checks (logged, revocable)
          </label>
        </div>
        {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
        <button
          type="button"
          disabled={busy || !consent || text.trim().length < 20}
          onClick={upload}
          className="mt-3 w-full rounded-xl bg-indigo-700 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-800 disabled:opacity-40"
        >
          {busy ? 'Masking, extracting, anchoring…' : 'Process document'}
        </button>
      </section>

      {result && (
        <section className="space-y-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-800">Privacy Shield applied</p>
            {result.masked_fields.length === 0 ? (
              <p className="mt-1 text-xs text-amber-700">No personal identifiers found in this document.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-xs text-amber-900">
                {result.masked_fields.map((f, i) => (
                  <li key={i}>· {f.label} <span className="font-mono">{f.preview}</span> → {f.masked_token}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">What Saarthi read</h3>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                result.ai_mode === 'live_gateway' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
              }`}>
                {result.ai_mode === 'live_gateway' ? 'Google Gemini' : 'sample fallback'}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {Object.entries(extracted)
                .filter(([k]) => !k.startsWith('_') && k !== 'evidence')
                .map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{k.replaceAll('_', ' ')}</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {typeof v === 'number' && k.includes('insured') || k.includes('limit') ? inr(Number(v)) : String(v ?? '—')}
                    </dd>
                  </div>
                ))}
            </dl>
            {Array.isArray(extracted.evidence) && (extracted.evidence as Array<{ field: string; page: number; verbatim_snippet: string }>).length > 0 && (
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Evidence (page + verbatim)</p>
                <ul className="mt-1 space-y-1.5">
                  {(extracted.evidence as Array<{ field: string; page: number; verbatim_snippet: string }>).map((ev, i) => (
                    <li key={i} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                      <span className="font-semibold text-slate-700">{ev.field}</span>
                      <span className="text-slate-400"> · page {ev.page ?? '?'}</span>
                      <p className="mt-0.5 italic text-slate-500">&ldquo;{ev.verbatim_snippet}&rdquo;</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Tamper-evident anchor</p>
            <p className="mt-1 break-all font-mono text-[11px] text-slate-600">SHA-256 {result.doc_sha256.slice(0, 32)}…</p>
            <p className="mt-1 text-xs text-slate-500">
              {result.anchor.mode === 'sepolia_live' ? (
                <>Anchored on Sepolia: <a className="text-indigo-700 underline" href={result.anchor.explorer_url} target="_blank" rel="noreferrer">{result.anchor.explorer_url}</a></>
              ) : (
                result.anchor.note || 'Demo anchor recorded locally.'
              )}
            </p>
          </div>
        </section>
      )}

      {caseData && caseData.documents.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">Documents in this case</h3>
          <ul className="mt-2 space-y-1.5">
            {caseData.documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span className="font-medium text-slate-700">{d.doc_type.replaceAll('_', ' ')}</span>
                <span className="font-mono text-[10px] text-slate-400">{d.id.slice(0, 8)}…</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
