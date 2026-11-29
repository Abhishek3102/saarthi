'use client'

import { use, useRef, useState } from 'react'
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
  masked_fields: Array<{ field_type: string; label: string; preview: string; masked_token?: string }>
  extracted: Record<string, unknown>
  doc_sha256: string
  anchor: { mode: string; commitment_hash: string; explorer_url: string; note?: string }
  ai_mode: string
}

type OcrField = { label: string; value: string; masked: boolean }

type FileOcrResult = {
  file_name: string
  content_type: string
  size_bytes: number
  storage: { stored: boolean; provider?: string; secure_url?: string; note: string }
  ocr_text: string
  ocr_engine: string
  fields: OcrField[]
  ai_mode: string
}

const DOC_TYPES = [
  { key: 'POLICY', label: 'Policy document', sample: SAMPLE_POLICY, hint: 'Sum insured, room limits, co-pay, waiting periods.' },
  { key: 'ESTIMATE', label: 'Cost estimate', sample: SAMPLE_BILL, hint: 'Hospital estimate before admission.' },
  { key: 'FINAL_BILL', label: 'Final bill', sample: SAMPLE_BILL, hint: 'Line items and insurer deductions.' },
  { key: 'APPROVAL_LETTER', label: 'Approval letter', sample: SAMPLE_BILL, hint: 'What the insurer actually approved.' },
]

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,text/plain,.txt,.pdf,.jpg,.jpeg,.png,.webp,.heic'

export default function UploadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: caseData, mutate } = useCase(id)
  const [docType, setDocType] = useState('POLICY')
  const [mode, setMode] = useState<'file' | 'text'>('file')
  const [text, setText] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<UploadResult | null>(null)
  const [fileResult, setFileResult] = useState<FileOcrResult | null>(null)
  const [fields, setFields] = useState<OcrField[]>([])
  const [dragOver, setDragOver] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const active = DOC_TYPES.find((d) => d.key === docType)!

  async function sendFile(file: File) {
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('doc_type', docType)
      body.append('consent_purpose', 'estimate-and-checks')
      const res = await fetch(`/api/cases/${id}/documents/file`, { method: 'POST', body })
      if (!res.ok) {
        const detail = await res.json().catch(() => null)
        throw new Error(detail?.detail || 'Could not read that file')
      }
      const data: FileOcrResult = await res.json()
      setFileResult(data)
      setFields(data.fields)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  function setField(i: number, patch: Partial<OcrField>) {
    setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)))
  }

  function buildReviewText() {
    return fields
      .map((f) => (f.value ? `${f.label}: ${f.masked ? '[MASKED]' : f.value}` : f.label))
      .join('\n')
  }

  async function process() {
    setBusy(true)
    setError('')
    try {
      const textToSend = mode === 'file' ? buildReviewText() : text
      const payload = {
        doc_type: docType,
        text: textToSend,
        keep_fields: [],
        user_masked_fields: mode === 'file' ? fields.filter((f) => f.masked).map((f) => f.label) : [],
        consent_purpose: 'estimate-and-checks',
      }
      const res = await apiFetch<UploadResult>(`/api/cases/${id}/documents`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      setResult(res)
      setFileResult(null)
      setFields([])
      await mutate()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  const maskedCount = fields.filter((f) => f.masked).length
  const canProcess = consent && (mode === 'file' ? fields.length > 0 : text.trim().length >= 20)

  const fieldClass =
    'w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] disabled:bg-[var(--color-paper-2)] disabled:text-[var(--color-muted)]'

  return (
    <div className="space-y-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)]">
        <h2 className="text-base font-bold text-[var(--color-ink)]">Upload case documents</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Upload a document file (PDF, image, or text) or paste text directly. Review and mask confidential fields before explanatory analysis.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {DOC_TYPES.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => {
                setDocType(d.key)
                setResult(null)
                setFileResult(null)
                setFields([])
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

        <div className="mt-4 flex gap-1 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-1 text-xs font-semibold" role="tablist" aria-label="Input method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'file'}
            onClick={() => setMode('file')}
            className={`flex-1 rounded-[var(--radius-sm)] px-3 py-1.5 transition-colors ${
              mode === 'file'
                ? 'bg-[var(--color-surface-white)] text-[var(--color-ink)] shadow-sm'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            Upload file (OCR)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'text'}
            onClick={() => setMode('text')}
            className={`flex-1 rounded-[var(--radius-sm)] px-3 py-1.5 transition-colors ${
              mode === 'text'
                ? 'bg-[var(--color-surface-white)] text-[var(--color-ink)] shadow-sm'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            Paste text
          </button>
        </div>

        {mode === 'file' && (
          <div className="mt-4">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                const f = e.dataTransfer.files?.[0]
                if (f) sendFile(f)
              }}
              className={`rounded-[var(--radius-card)] border-2 border-dashed p-6 text-center transition-colors ${
                dragOver
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]/20'
                  : 'border-[var(--color-rule)] bg-[var(--color-paper-2)]'
              }`}
            >
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                Drop your {active.label.toLowerCase()} here
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">
                Photo (JPG, PNG, WebP), PDF, or text file · up to 10 MB
              </p>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
                className="mt-3"
              >
                {busy ? 'Reading document…' : 'Choose file'}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                className="sr-only"
                aria-label="Upload document file"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) sendFile(f)
                  e.target.value = ''
                }}
              />
            </div>

            {fileResult && fields.length > 0 && (
              <div className="mt-4 rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--color-ink)]">Review before processing</p>
                    <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                      {fileResult.file_name} · {fields.length} fields transcribed. Edit any transcription errors and check confidential fields to mask them.
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {fileResult.ocr_engine === 'document_ai' && (
                      <span className="rounded-[var(--radius-pill)] border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)] font-mono">
                        Document AI
                      </span>
                    )}
                    <span className={`rounded-[var(--radius-pill)] border px-2 py-0.5 text-xs font-semibold font-mono ${
                      fileResult.storage.stored
                        ? 'border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
                        : 'border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] text-[var(--color-muted)]'
                    }`}>
                      {fileResult.storage.stored ? 'Stored in vault' : 'In-memory only'}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-xs text-[var(--color-muted)]">{fileResult.storage.note}</p>

                <div className="mt-3 flex items-center gap-2 text-xs">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setFields(fields.map((f) => ({ ...f, masked: true })))}
                  >
                    Mask all
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => setFields(fields.map((f) => ({ ...f, masked: false })))}
                  >
                    Unmask all
                  </Button>
                  <span className="ml-auto font-mono text-xs text-[var(--color-muted)]">
                    {maskedCount} masked
                  </span>
                </div>

                <ul className="mt-3 space-y-2">
                  {fields.map((f, i) => (
                    <li key={i} className="grid grid-cols-[1fr_1.4fr_auto_auto] items-center gap-2 rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-2 shadow-sm">
                      <input
                        aria-label={`Field ${i + 1} label`}
                        className={fieldClass}
                        value={f.label}
                        onChange={(e) => setField(i, { label: e.target.value })}
                      />
                      {f.masked ? (
                        <span className="truncate rounded-[var(--radius-input)] bg-[var(--color-paper-2)] px-2.5 py-1.5 font-mono text-xs text-[var(--color-muted)]" aria-label={`Field ${i + 1} value masked`}>
                          •••••••• sent as [MASKED]
                        </span>
                      ) : (
                        <input
                          aria-label={`Field ${i + 1} value`}
                          className={fieldClass}
                          value={f.value}
                          onChange={(e) => setField(i, { value: e.target.value })}
                          placeholder="value"
                        />
                      )}
                      <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-[var(--color-ink-2)]">
                        <input
                          type="checkbox"
                          checked={f.masked}
                          onChange={(e) => setField(i, { masked: e.target.checked })}
                          className="rounded border-[var(--color-rule)] accent-[var(--color-accent)]"
                        />
                        Mask
                      </label>
                      <button
                        type="button"
                        aria-label={`Remove field ${i + 1}`}
                        onClick={() => setFields(fields.filter((_, j) => j !== i))}
                        className="rounded p-1 text-xs text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
                  The OCR model transcribes the document text initially; the analysis model only receives the reviewed text with your chosen masks applied.
                </p>
              </div>
            )}
          </div>
        )}

        {mode === 'text' && (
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
        )}

        <label className="mt-4 flex items-center gap-2 text-xs text-[var(--color-ink-2)]">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="rounded border-[var(--color-rule)] accent-[var(--color-accent)]"
          />
          I consent to processing for hospital expense estimates and deduction checks under DPDP guidelines.
        </label>

        {error && <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

        <Button
          disabled={busy || !canProcess}
          onClick={process}
          className="mt-4 w-full"
        >
          {busy ? 'Masking and extracting…' : 'Save and process document'}
        </Button>
      </section>

      {result && (
        <section className="rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Extraction & privacy record</h3>
            <span className={`rounded-[var(--radius-pill)] border px-2 py-0.5 text-xs font-semibold font-mono ${
              result.ai_mode === 'live_gateway'
                ? 'border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
                : 'border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-muted)]'
            }`}>
              {result.ai_mode === 'live_gateway' ? 'Google Gemini' : 'Sample fallback'}
            </span>
          </div>

          <p className="text-xs text-[var(--color-muted)]">
            SHA-256 fingerprint: <span className="font-mono">{result.doc_sha256.slice(0, 16)}…</span>
          </p>

          {result.masked_fields.length > 0 && (
            <div>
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

          <div>
            <h4 className="text-xs font-bold text-[var(--color-ink)] mb-2">Extracted structured terms</h4>
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {Object.entries(result.extracted)
                .filter(([k]) => !k.startsWith('_') && k !== 'evidence' && k !== 'line_items' && k !== 'deductions' && k !== 'sub_limits')
                .map(([k, v]) => (
                  <div key={k} className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-2.5">
                    <dt className="text-xs font-medium text-[var(--color-muted)]">{k.replaceAll('_', ' ')}</dt>
                    <dd className="mt-0.5 font-bold font-mono text-[var(--color-ink)]">
                      {(typeof v === 'number' && (k.includes('insured') || k.includes('limit') || k.includes('rent') || k.includes('amount')))
                        ? inr(Number(v))
                        : typeof v === 'object' && v !== null
                        ? JSON.stringify(v)
                        : String(v ?? '—')}
                    </dd>
                  </div>
                ))}
            </dl>
          </div>

          {Array.isArray(result.extracted.line_items) && result.extracted.line_items.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[var(--color-ink)] mb-2">
                Line items ({result.extracted.line_items.length})
              </h4>
              <div className="overflow-x-auto rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-rule-subtle)] text-[var(--color-muted)] font-medium">
                    <tr>
                      <th className="p-2.5">Description</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5 text-right">Qty</th>
                      <th className="p-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-rule-subtle)] font-mono">
                    {(result.extracted.line_items as Array<{ description?: string; category?: string; quantity?: number; amount?: number }>).map((item, idx) => (
                      <tr key={idx} className="hover:bg-[var(--color-surface-white)]/40 transition-colors">
                        <td className="p-2.5 text-[var(--color-ink)] font-sans">{item.description || '—'}</td>
                        <td className="p-2.5 text-[var(--color-ink-2)]">
                          <span className="rounded-[var(--radius-pill)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] px-2 py-0.5 text-[10px]">
                            {item.category || 'general'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right text-[var(--color-ink-2)]">{item.quantity ?? 1}</td>
                        <td className="p-2.5 text-right font-bold text-[var(--color-ink)]">{typeof item.amount === 'number' ? inr(item.amount) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {Array.isArray(result.extracted.deductions) && result.extracted.deductions.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[var(--color-ink)] mb-2">
                Deductions & non-payable ({result.extracted.deductions.length})
              </h4>
              <div className="overflow-x-auto rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--color-rule-subtle)] text-[var(--color-muted)] font-medium">
                    <tr>
                      <th className="p-2.5">Deduction item</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-rule-subtle)] font-mono">
                    {(result.extracted.deductions as Array<{ label?: string; category?: string; amount?: number }>).map((d, idx) => (
                      <tr key={idx} className="hover:bg-[var(--color-surface-white)]/40 transition-colors">
                        <td className="p-2.5 text-[var(--color-ink)] font-sans">{d.label || '—'}</td>
                        <td className="p-2.5 text-[var(--color-ink-2)]">
                          <span className="rounded-[var(--radius-pill)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] px-2 py-0.5 text-[10px]">
                            {d.category || 'deduction'}
                          </span>
                        </td>
                        <td className="p-2.5 text-right font-bold text-[var(--color-danger)]">{typeof d.amount === 'number' ? inr(d.amount) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {Array.isArray(result.extracted.evidence) && (result.extracted.evidence as Array<{ field: string; page: number; verbatim_snippet: string }>).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-[var(--color-ink)] mb-1.5">Evidence citations (page & snippet)</p>
              <ul className="space-y-1.5">
                {(result.extracted.evidence as Array<{ field: string; page: number; verbatim_snippet: string }>).map((ev, i) => (
                  <li key={i} className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-2.5 text-xs">
                    <span className="font-semibold text-[var(--color-ink)]">{ev.field}</span>
                    <span className="text-[var(--color-muted)] font-mono"> · page {ev.page ?? '?'}</span>
                    <p className="mt-0.5 italic text-[var(--color-ink-2)]">&ldquo;{ev.verbatim_snippet}&rdquo;</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
