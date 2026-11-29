'use client'

import { use, useState } from 'react'
import { apiFetch, inr } from '@/lib/api'
import { useCase } from '../layout'
import { Button } from '@/components/ui/button'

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
Room: Single Private Rs 5,00,000/day x 3 days = Rs 15,000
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
        body: JSON.stringify({
          doc_type: docType,
          raw_text: text,
          purpose_consent: consent,
          keep_fields: [],
        }),
      })
      setResult(res)
      await mutate()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-base font-bold text-[var(--color-ink)]">Upload case documents</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Paste the document text. Personal identifying fields will be masked locally before any AI processing.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {DOC_TYPES.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => {
                setDocType(d.key)
                setResult(null)
              }}
              className={`rounded-[var(--radius-pill)] px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] ${
                docType === d.key
                  ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                  : 'border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <p className="mt-2 text-xs text-[var(--color-muted)]">{active.hint}</p>

        <div className="mt-3">
          <div className="flex items-center justify-between">
            <label htmlFor="doc-text" className="text-xs font-semibold text-[var(--color-ink-2)]">Document text</label>
            <Button
              variant="link"
              size="xs"
              onClick={() => setText(active.sample)}
            >
              Paste sample text
            </Button>
          </div>
          <textarea
            id="doc-text"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste policy clauses, bill line items, or approval letter text here…"
            className="mt-1 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-3 font-mono text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          />
        </div>

        <label className="mt-3 flex items-center gap-2 text-xs text-[var(--color-ink-2)]">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="rounded border-[var(--color-rule)] accent-[var(--color-accent)]"
          />
          I consent to redacting and analyzing this document for hospital expense guidance under DPDP regulations.
        </label>

        {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

        <Button
          disabled={busy || !text.trim() || !consent}
          onClick={upload}
          className="mt-4"
        >
          {busy ? 'Masking and extracting…' : 'Save and process document'}
        </Button>
      </section>

      {result && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Extraction & privacy record</h3>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            Cryptographic SHA-256 fingerprint: <span className="font-mono">{result.doc_sha256.slice(0, 16)}…</span>
          </p>

          {result.masked_fields.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-semibold text-[var(--color-ink)]">Masked fields before AI analysis:</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {result.masked_fields.map((f, i) => (
                  <span
                    key={i}
                    className="rounded-[var(--radius-pill)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-2 py-0.5 text-xs text-[var(--color-ink-2)] font-mono"
                  >
                    {f.label}: {f.preview}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3">
            <p className="text-xs font-semibold text-[var(--color-ink)]">Extracted terms:</p>
            <pre className="mt-1 max-h-48 overflow-y-auto font-mono text-xs text-[var(--color-ink-2)]">
              {JSON.stringify(result.extracted, null, 2)}
            </pre>
          </div>
        </section>
      )}

      {caseData && caseData.documents.length > 0 && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Uploaded documents in this case</h3>
          <ul className="mt-3 space-y-2">
            {caseData.documents.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-3 py-2 text-xs"
              >
                <span className="font-semibold text-[var(--color-ink)] font-mono">{d.doc_type}</span>
                <span className="text-[var(--color-muted)] font-mono">ID: {d.id.slice(0, 8)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
