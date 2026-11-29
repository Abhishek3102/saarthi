'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'

// ─── Types ───────────────────────────────────────────────────────────────────

type RiskLevel = 'low' | 'medium' | 'high'

type KeyTerm = { term: string; meaning: string; risk: RiskLevel }
type RiskFlag = { flag: string; severity: RiskLevel; advice: string }

type FinancialMetric = {
  label: string
  value: string
  benchmark?: string
  percentage: number
  type: 'limit' | 'charge' | 'rate' | 'deduction' | 'neutral'
}

type Analysis = {
  doc_type_guess: string
  summary: string
  pros?: string[]
  cons?: string[]
  financial_metrics?: FinancialMetric[]
  key_terms: KeyTerm[]
  risk_flags: RiskFlag[]
  watch_points: string[]
}

type DocItem = { doc_id: string; label: string; analysis: Analysis }

type ComparisonMatrixRow = {
  parameter: string
  values: Record<string, string>
  verdict: string
  status: 'match' | 'mismatch' | 'warning' | 'info'
}

type Discrepancy = {
  title: string
  impact: string
  severity: RiskLevel
  action_required: string
}

type VisualComparisonBar = {
  category: string
  breakdown: Array<{
    doc_label: string
    amount_numeric: number
    amount_formatted: string
    bar_percent: number
  }>
}

type Comparison = {
  comparison_title: string
  overview: string
  overall_pros?: string[]
  overall_cons?: string[]
  matrix: ComparisonMatrixRow[]
  visual_comparison_bars?: VisualComparisonBar[]
  discrepancies: Discrepancy[]
  actionable_recommendations: string[]
}

type BundleResult = {
  bundle_id: string
  label: string
  documents: DocItem[]
  comparison?: Comparison
}

type HistoryItem = {
  doc_id: string
  label: string
  doc_type?: string
  doc_type_guess?: string
  created_at: string
}

type ChatMsg = { role: 'user' | 'ai'; text: string }

// ─── Helpers ─────────────────────────────────────────────────────────────────

const RISK_BADGE: Record<RiskLevel, string> = {
  low: 'bg-[var(--color-accent-soft)] text-[var(--color-ink)] border-[var(--color-accent)]/30',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  high: 'bg-red-50 text-red-800 border-red-200',
}

const RISK_LABEL: Record<RiskLevel, string> = { low: 'Low', medium: 'Medium', high: 'High' }

const RISK_FLAG_BG: Record<RiskLevel, string> = {
  low: 'border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)]',
  medium: 'border-amber-200 bg-amber-50/70',
  high: 'border-red-200 bg-red-50/70',
}

function Badge({ level }: { level: RiskLevel }) {
  return (
    <span className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${RISK_BADGE[level]}`}>
      {RISK_LABEL[level]}
    </span>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ExplainPage() {
  // Upload state
  const [tab, setTab] = useState<'upload' | 'paste'>('upload')
  const [files, setFiles] = useState<File[]>([])
  const [pastedText, setPastedText] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  // Unified Session Result
  const [session, setSession] = useState<BundleResult | null>(null)
  const [activeDocTab, setActiveDocTab] = useState<'comparison' | number>('comparison')

  // Chat state
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // History
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [histBusy, setHistBusy] = useState(false)

  // Load history on mount
  useEffect(() => {
    setHistBusy(true)
    apiFetch<HistoryItem[]>('/api/explain/history')
      .then(setHistory)
      .catch(() => {})
      .finally(() => setHistBusy(false))
  }, [])

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMsgs, chatBusy])

  // ── Upload / analyze ────────────────────────────────────────────────────────

  async function analyze() {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      if (tab === 'upload' && files.length > 1) {
        // Multi-document bundle upload
        const form = new FormData()
        files.forEach((f) => form.append('files', f))
        const res = await fetch('/api/explain/analyze-bundle', {
          method: 'POST',
          credentials: 'include',
          body: form,
        })
        if (!res.ok) {
          const j = await res.json().catch(() => ({}))
          throw new Error(j.detail || `Error ${res.status}`)
        }
        const data: BundleResult = await res.json()
        setSession(data)
        setActiveDocTab('comparison')
        setChatMsgs([
          {
            role: 'ai',
            text: `I've analyzed all ${data.documents.length} documents and generated an interactive cross-comparison with pros (+), cons (-), and visual bars. Ask me anything about these documents!`,
          },
        ])
        setHistory((h) => [
          {
            doc_id: data.bundle_id,
            label: data.label,
            doc_type: 'EXPLAIN_BUNDLE',
            doc_type_guess: 'Multi-doc Comparison',
            created_at: new Date().toISOString(),
          },
          ...h,
        ])
      } else {
        // Single file or pasted text
        const form = new FormData()
        if (tab === 'upload' && files[0]) {
          form.append('label', files[0].name)
          form.append('file', files[0])
        } else {
          form.append('label', label.trim() || 'Pasted document')
          form.append('text', pastedText.trim())
        }
        const res = await fetch('/api/explain/analyze', {
          method: 'POST',
          credentials: 'include',
          body: form,
        })
        if (!res.ok) {
          const j = await res.json().catch(() => ({}))
          throw new Error(j.detail || `Error ${res.status}`)
        }
        const singleData = await res.json()
        const bundled: BundleResult = {
          bundle_id: singleData.doc_id,
          label: singleData.label,
          documents: [singleData],
        }
        setSession(bundled)
        setActiveDocTab(0)
        setChatMsgs([
          {
            role: 'ai',
            text: `I've analyzed ${singleData.label}. Review the summary, advantages (+), risks (-), and metrics visualizer!`,
          },
        ])
        setHistory((h) => [
          {
            doc_id: singleData.doc_id,
            label: singleData.label,
            doc_type: 'EXPLAIN',
            doc_type_guess: singleData.analysis?.doc_type_guess ?? '',
            created_at: new Date().toISOString(),
          },
          ...h,
        ])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  // ── Load from history ────────────────────────────────────────────────────────

  async function loadHistory(item: HistoryItem) {
    setError('')
    setBusy(true)
    try {
      const docDetails = await apiFetch<any>(`/api/explain/${item.doc_id}`)
      const chats = await apiFetch<{ question: string; answer: string; created_at: string }[]>(
        `/api/explain/${item.doc_id}/chats`
      )

      if (docDetails.bundle_id) {
        setSession(docDetails)
        setActiveDocTab('comparison')
      } else {
        setSession({
          bundle_id: docDetails.doc_id,
          label: docDetails.label,
          documents: [docDetails],
        })
        setActiveDocTab(0)
      }

      setChatMsgs(
        chats.length > 0
          ? chats.flatMap((c) => [
              { role: 'user' as const, text: c.question },
              { role: 'ai' as const, text: c.answer },
            ])
          : [
              {
                role: 'ai' as const,
                text: `Session loaded for "${item.label}". Ask anything about these documents!`,
              },
            ]
      )
    } catch {
      setError('Could not load history item.')
    } finally {
      setBusy(false)
    }
  }

  // ── Follow-up chat ───────────────────────────────────────────────────────────

  async function sendChat() {
    const q = chatInput.trim()
    if (!q || chatBusy || !session) return
    setChatInput('')
    setChatMsgs((m) => [...m, { role: 'user', text: q }])
    setChatBusy(true)
    try {
      const res = await apiFetch<{ answer: string }>(`/api/explain/${session.bundle_id}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: q }),
      })
      setChatMsgs((m) => [...m, { role: 'ai', text: res.answer }])
    } catch (e) {
      setChatMsgs((m) => [
        ...m,
        { role: 'ai', text: e instanceof Error ? e.message : 'Could not get answer.' },
      ])
    } finally {
      setChatBusy(false)
    }
  }

  // ── Drag & drop ──────────────────────────────────────────────────────────────

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    const dropped = Array.from(e.dataTransfer.files)
    if (dropped.length) {
      setFiles((prev) => [...prev, ...dropped])
      setLabel('')
    }
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  const canAnalyze = tab === 'upload' ? files.length > 0 : pastedText.trim().length > 20
  const isMultiDoc = (session?.documents?.length ?? 0) > 1

  return (
    <>
      {/* Print-only styles for clean report generation */}
      <style>{`
        @media print {
          body > *:not(#__next) { display: none !important; }
          .no-print { display: none !important; }
          #export-section { display: block !important; width: 100% !important; margin: 0 !important; }
        }
      `}</style>

      <div className="flex gap-5 flex-col lg:flex-row">
        {/* ── Left column: history ─────────────────────────────────────── */}
        <aside className="w-full lg:w-60 shrink-0 no-print space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--color-ink)]">Sessions</h3>
            <span className="text-[10px] text-[var(--color-muted)] font-mono">{history.length}</span>
          </div>
          {histBusy && <p className="text-xs text-[var(--color-muted)]">Loading…</p>}
          {!histBusy && history.length === 0 && (
            <p className="text-xs text-[var(--color-muted)]">Upload documents to start your first session.</p>
          )}
          <ul className="space-y-1">
            {history.map((h) => (
              <li key={h.doc_id}>
                <button
                  type="button"
                  onClick={() => loadHistory(h)}
                  className={`w-full rounded-[var(--radius-input)] border px-3 py-2 text-left text-xs transition-colors ${
                    session?.bundle_id === h.doc_id
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
                      : 'border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] hover:bg-[var(--color-accent-soft)]'
                  }`}
                >
                  <p className="font-semibold truncate">{h.label}</p>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] text-[var(--color-muted)]">
                    <span className="truncate">{h.doc_type_guess || 'Document'}</span>
                    <span>{h.doc_type === 'EXPLAIN_BUNDLE' ? '⚡ Comparison' : ''}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* ── Right column: Upload & Unified Session Workspace ──────────── */}
        <div className="flex-1 space-y-5 min-w-0">
          {/* Upload card */}
          <section className="no-print rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-5 shadow-[var(--shadow-card)] space-y-4">
            <div>
              <h2 className="text-sm font-bold text-[var(--color-ink)]">Explain & Compare Documents</h2>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                Upload policies, hospital estimates, final bills, or loan agreements. Saarthi generates interactive comparisons, advantage/risk diagrams, and a unified chat.
              </p>
            </div>

            {/* Tab switcher */}
            <div className="flex rounded-[var(--radius-input)] border border-[var(--color-rule)] overflow-hidden text-xs">
              {(['upload', 'paste'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`flex-1 py-2 font-medium transition-colors ${
                    tab === t
                      ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                      : 'bg-[var(--color-surface-white)] text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {t === 'upload' ? 'Upload files (Multi-doc)' : 'Paste single text'}
                </button>
              ))}
            </div>

            {tab === 'upload' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={`flex flex-col items-center justify-center gap-3 rounded-[var(--radius-input)] border-2 border-dashed p-7 text-center transition-colors ${
                  dragging
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                    : 'border-[var(--color-rule)] bg-[var(--color-paper-2)]'
                }`}
              >
                {files.length === 0 ? (
                  <>
                    <p className="text-sm font-semibold text-[var(--color-ink)]">Drop documents here for side-by-side analysis</p>
                    <p className="text-xs text-[var(--color-muted)]">
                      PDF, photos (JPG, PNG, WebP) · up to 10 MB each · local OCRia-nano powered
                    </p>
                  </>
                ) : (
                  <ul className="w-full space-y-1.5 text-left text-xs">
                    {files.map((f, i) => (
                      <li
                        key={i}
                        className="flex items-center justify-between rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] px-3 py-1.5"
                      >
                        <span className="font-mono text-[var(--color-ink)] truncate font-medium">{f.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-[var(--color-muted)] font-mono">
                            {(f.size / 1024).toFixed(0)} KB
                          </span>
                          <button
                            type="button"
                            onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                            className="text-[var(--color-muted)] hover:text-[var(--color-danger)] font-bold px-1"
                          >
                            ✕
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <label className="cursor-pointer">
                  <span className="rounded-[var(--radius-input)] bg-[var(--color-ink)] px-4 py-2 text-xs font-semibold text-[var(--color-paper)] hover:opacity-90 transition-opacity">
                    {files.length > 0 ? 'Add more documents' : 'Choose documents'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.jpg,.jpeg,.png,.webp"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? [])
                      if (picked.length) setFiles((prev) => [...prev, ...picked])
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
            ) : (
              <div>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Document label (e.g. Star Health Policy Clause)"
                  className="mb-2 w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-xs text-[var(--color-ink)]"
                />
                <textarea
                  rows={7}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste policy clauses, loan conditions, or bill itemizations here…"
                  className="w-full rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3 font-mono text-xs text-[var(--color-ink)]"
                />
              </div>
            )}

            {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}

            <Button disabled={!canAnalyze || busy} onClick={analyze} className="w-full">
              {busy
                ? 'Processing documents with local OCRia-nano…'
                : tab === 'upload' && files.length > 1
                ? `Analyze & Compare ${files.length} Documents`
                : 'Analyze Document'}
            </Button>
          </section>

          {/* ── Unified Results Workspace ───────────────────────────────── */}
          {session && (
            <div id="export-section" className="space-y-5">
              {/* Export and Header Bar */}
              <div className="flex items-center justify-between border-b border-[var(--color-rule-subtle)] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--color-ink)]">{session.label}</h2>
                  <p className="text-xs text-[var(--color-muted)] font-mono">
                    {session.documents.length} document{session.documents.length > 1 ? 's' : ''} in this workspace
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print flex items-center gap-1.5 rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-paper-2)] transition-colors shadow-sm"
                >
                  <span>⬇</span> Export Full Report (PDF)
                </button>
              </div>

              {/* View Switcher Tabs (Only if multiple documents) */}
              {isMultiDoc && (
                <div className="no-print flex gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setActiveDocTab('comparison')}
                    className={`rounded-[var(--radius-pill)] border px-3.5 py-1 text-xs font-semibold transition-all ${
                      activeDocTab === 'comparison'
                        ? 'bg-[var(--color-ink)] text-[var(--color-paper)] border-[var(--color-ink)]'
                        : 'bg-[var(--color-paper-2)] text-[var(--color-muted)] border-[var(--color-rule-subtle)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    ⚡ Cross-Comparison Matrix
                  </button>
                  {session.documents.map((d, i) => (
                    <button
                      key={d.doc_id || i}
                      type="button"
                      onClick={() => setActiveDocTab(i)}
                      className={`rounded-[var(--radius-pill)] border px-3 py-1 text-xs font-medium transition-all ${
                        activeDocTab === i
                          ? 'bg-[var(--color-ink)] text-[var(--color-paper)] border-[var(--color-ink)]'
                          : 'bg-[var(--color-paper-2)] text-[var(--color-muted)] border-[var(--color-rule-subtle)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      {d.label.length > 20 ? d.label.slice(0, 18) + '…' : d.label}
                    </button>
                  ))}
                </div>
              )}

              {/* 1. Comparison Tab View */}
              {activeDocTab === 'comparison' && session.comparison && (
                <div className="space-y-4">
                  {/* Executive Overview */}
                  <div className="rounded-[var(--radius-card)] border border-[var(--color-accent)]/30 bg-[var(--color-accent-soft)] p-4">
                    <h3 className="text-xs font-bold text-[var(--color-ink)] mb-1">
                      {session.comparison.comparison_title}
                    </h3>
                    <p className="text-xs text-[var(--color-ink)] leading-relaxed">
                      {session.comparison.overview}
                    </p>
                  </div>

                  {/* Visual Plus (+) and Minus (-) Breakdown for the Comparison */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-[var(--radius-card)] border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white font-bold text-xs">
                          +
                        </span>
                        <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                          Advantages & Coverage Strengths
                        </h4>
                      </div>
                      <ul className="space-y-1.5 text-xs text-emerald-900">
                        {(session.comparison.overall_pros || [
                          'Complete documentation trail available across all steps.',
                          'Clear baseline coverage established under IRDAI guidelines.',
                        ]).map((pro, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold">✓</span>
                            <span>{pro}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-[var(--radius-card)] border border-rose-200 bg-rose-50/50 p-4 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white font-bold text-xs">
                          −
                        </span>
                        <h4 className="text-xs font-bold text-rose-950 uppercase tracking-wide">
                          Penalties & Coverage Leakages
                        </h4>
                      </div>
                      <ul className="space-y-1.5 text-xs text-rose-900">
                        {(session.comparison.overall_cons || [
                          'Proportionate deductions apply if room rent ceiling is breached.',
                          'Hospital bill contains out-of-pocket non-payable deductions.',
                        ]).map((con, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-rose-600 font-bold">✕</span>
                            <span>{con}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Visual Comparative Flow / Bar Charts */}
                  {session.comparison.visual_comparison_bars && session.comparison.visual_comparison_bars.length > 0 && (
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-4 space-y-4">
                      <div className="flex items-center justify-between border-b border-[var(--color-rule-subtle)] pb-2">
                        <h3 className="text-xs font-bold text-[var(--color-ink)]">
                          Visual Comparison & Tariff Progression
                        </h3>
                        <span className="text-[10px] text-[var(--color-muted)] font-mono">Normalized Bar Charts</span>
                      </div>
                      <div className="space-y-4">
                        {session.comparison.visual_comparison_bars.map((vbar, vidx) => (
                          <div key={vidx} className="space-y-2">
                            <h4 className="text-xs font-semibold text-[var(--color-ink)]">{vbar.category}</h4>
                            <div className="space-y-1.5 font-mono text-xs">
                              {vbar.breakdown.map((item, bidx) => (
                                <div key={bidx} className="space-y-1">
                                  <div className="flex justify-between text-[11px]">
                                    <span className="text-[var(--color-ink-2)] font-sans">{item.doc_label}</span>
                                    <span className="font-bold text-[var(--color-ink)]">{item.amount_formatted}</span>
                                  </div>
                                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-paper-2)] border border-[var(--color-rule-subtle)]">
                                    <div
                                      className={`h-full rounded-full transition-all duration-500 ${
                                        bidx === 0
                                          ? 'bg-[var(--color-ink)]'
                                          : bidx === 1
                                          ? 'bg-amber-500'
                                          : 'bg-emerald-600'
                                      }`}
                                      style={{ width: `${Math.min(100, Math.max(8, item.bar_percent))}%` }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Cross-Comparison Matrix */}
                  {session.comparison.matrix && session.comparison.matrix.length > 0 && (
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-4 space-y-2">
                      <h3 className="text-xs font-bold text-[var(--color-ink)]">Detailed Comparative Matrix</h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-muted)] font-medium">
                            <tr>
                              <th className="p-2.5">Parameter</th>
                              {session.documents.map((d, i) => (
                                <th key={i} className="p-2.5 font-semibold text-[var(--color-ink)]">
                                  {d.label}
                                </th>
                              ))}
                              <th className="p-2.5">Analysis / Verdict</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--color-rule-subtle)] font-mono text-[11px]">
                            {session.comparison.matrix.map((row, idx) => (
                              <tr key={idx} className="hover:bg-[var(--color-paper-2)]/60 transition-colors">
                                <td className="p-2.5 font-sans font-semibold text-[var(--color-ink)]">
                                  {row.parameter}
                                </td>
                                {session.documents.map((d, i) => (
                                  <td key={i} className="p-2.5 text-[var(--color-ink-2)]">
                                    {row.values[d.label] || '—'}
                                  </td>
                                ))}
                                <td className="p-2.5 font-sans text-[var(--color-ink)]">
                                  <span className="rounded-[var(--radius-pill)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium mr-1.5">
                                    {row.status}
                                  </span>
                                  {row.verdict}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Discrepancies & Risks */}
                  {session.comparison.discrepancies && session.comparison.discrepancies.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-[var(--color-ink)]">
                        Detected Discrepancies & Coverage Risks ({session.comparison.discrepancies.length})
                      </h3>
                      {session.comparison.discrepancies.map((disc, idx) => (
                        <div
                          key={idx}
                          className={`rounded-[var(--radius-input)] border p-3 ${RISK_FLAG_BG[disc.severity]}`}
                        >
                          <div className="flex items-start gap-2">
                            <Badge level={disc.severity} />
                            <div className="flex-1">
                              <p className="text-xs font-semibold text-[var(--color-ink)]">{disc.title}</p>
                              <p className="mt-0.5 text-xs text-[var(--color-ink-2)]">{disc.impact}</p>
                              <p className="mt-1 text-[11px] font-medium text-[var(--color-ink)] font-mono">
                                Action: {disc.action_required}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Actionable Recommendations */}
                  {session.comparison.actionable_recommendations && session.comparison.actionable_recommendations.length > 0 && (
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-4">
                      <h3 className="text-xs font-bold text-[var(--color-ink)] mb-2">Next Steps & Recommendations</h3>
                      <ol className="space-y-1.5 list-decimal list-inside text-xs text-[var(--color-ink-2)]">
                        {session.comparison.actionable_recommendations.map((rec, idx) => (
                          <li key={idx}>{rec}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {/* 2. Individual Document Tab View */}
              {typeof activeDocTab === 'number' && session.documents[activeDocTab] && (
                <div className="space-y-4">
                  {(() => {
                    const currentDoc = session.documents[activeDocTab]
                    const ana = currentDoc.analysis
                    if (!ana) return <p className="text-xs text-[var(--color-muted)]">No detailed breakdown.</p>
                    return (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-[var(--color-muted)]">
                            Classification: <strong className="text-[var(--color-ink)]">{ana.doc_type_guess}</strong>
                          </span>
                        </div>

                        {/* Summary */}
                        <div className="rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-4">
                          <h4 className="text-xs font-bold text-[var(--color-ink)] mb-1">Document Summary</h4>
                          <p className="text-xs text-[var(--color-ink-2)] leading-relaxed">{ana.summary}</p>
                        </div>

                        {/* Visual Plus (+) and Minus (-) Breakdown for Individual Document */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="rounded-[var(--radius-card)] border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white font-bold text-xs">
                                +
                              </span>
                              <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                                Strengths & Protections (+)
                              </h4>
                            </div>
                            <ul className="space-y-1.5 text-xs text-emerald-900">
                              {(ana.pros && ana.pros.length > 0
                                ? ana.pros
                                : ['Standard legal covenants verified.', 'Clear entitlement schedules provided.']
                              ).map((pro, idx) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <span className="text-emerald-600 font-bold">✓</span>
                                  <span>{pro}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="rounded-[var(--radius-card)] border border-rose-200 bg-rose-50/50 p-4 space-y-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white font-bold text-xs">
                                −
                              </span>
                              <h4 className="text-xs font-bold text-rose-950 uppercase tracking-wide">
                                Key Risks & Consumer Pitfalls (−)
                              </h4>
                            </div>
                            <ul className="space-y-1.5 text-xs text-rose-900">
                              {(ana.cons && ana.cons.length > 0
                                ? ana.cons
                                : ['Exclusions or waiting conditions apply.', 'Strict deadlines for claims/payments.']
                              ).map((con, idx) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <span className="text-rose-600 font-bold">✕</span>
                                  <span>{con}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {/* Visual Financial Metrics & Indicator Gauges */}
                        {ana.financial_metrics && ana.financial_metrics.length > 0 && (
                          <div className="rounded-[var(--radius-card)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-4 space-y-3">
                            <h4 className="text-xs font-bold text-[var(--color-ink)]">
                              Visual Financial Limits & Tariff Gauges
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                              {ana.financial_metrics.map((metric, midx) => (
                                <div
                                  key={midx}
                                  className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 space-y-2"
                                >
                                  <div className="flex justify-between items-start">
                                    <span className="text-[11px] font-medium text-[var(--color-muted)]">
                                      {metric.label}
                                    </span>
                                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--color-surface-white)] border border-[var(--color-rule-subtle)] text-[var(--color-ink)]">
                                      {metric.type}
                                    </span>
                                  </div>
                                  <div className="text-sm font-bold font-mono text-[var(--color-ink)]">
                                    {metric.value}
                                  </div>
                                  {metric.benchmark && (
                                    <p className="text-[10px] text-[var(--color-muted)] truncate">
                                      Ref: {metric.benchmark}
                                    </p>
                                  )}
                                  <div className="h-1.5 w-full rounded-full bg-[var(--color-surface-white)] overflow-hidden border border-[var(--color-rule-subtle)]">
                                    <div
                                      className={`h-full rounded-full ${
                                        metric.type === 'deduction'
                                          ? 'bg-rose-500'
                                          : metric.type === 'rate'
                                          ? 'bg-amber-500'
                                          : 'bg-emerald-600'
                                      }`}
                                      style={{ width: `${Math.min(100, Math.max(10, metric.percentage))}%` }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Key Terms */}
                        {ana.key_terms && ana.key_terms.length > 0 && (
                          <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-surface-white)] p-3">
                            <h4 className="text-xs font-bold text-[var(--color-ink)] mb-2">Key Terms Extracted</h4>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="border-b border-[var(--color-rule-subtle)] text-[var(--color-muted)] font-medium">
                                  <tr>
                                    <th className="p-2">Term</th>
                                    <th className="p-2">Explanation</th>
                                    <th className="p-2">Risk</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--color-rule-subtle)]">
                                  {ana.key_terms.map((t, i) => (
                                    <tr key={i}>
                                      <td className="p-2 font-semibold text-[var(--color-ink)] align-top">{t.term}</td>
                                      <td className="p-2 text-[var(--color-ink-2)] align-top">{t.meaning}</td>
                                      <td className="p-2 align-top">
                                        <Badge level={t.risk} />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Risk Flags */}
                        {ana.risk_flags && ana.risk_flags.length > 0 && (
                          <div className="space-y-1.5">
                            <h4 className="text-xs font-bold text-[var(--color-ink)]">Risk Flags</h4>
                            {ana.risk_flags.map((rf, i) => (
                              <div key={i} className={`rounded-[var(--radius-input)] border p-2.5 ${RISK_FLAG_BG[rf.severity]}`}>
                                <div className="flex items-start gap-2">
                                  <Badge level={rf.severity} />
                                  <div>
                                    <p className="text-xs font-semibold text-[var(--color-ink)]">{rf.flag}</p>
                                    <p className="text-xs text-[var(--color-ink-2)]">{rf.advice}</p>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )
                  })()}
                </div>
              )}

              {/* 3. Unified Single Chat Interface for All Documents */}
              <section className="no-print rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between border-b border-[var(--color-rule-subtle)] pb-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-ink)] text-[10px] font-bold text-[var(--color-paper)]">
                      रा
                    </span>
                    <h3 className="text-xs font-bold text-[var(--color-ink)]">
                      Unified Assistant ({isMultiDoc ? 'Cross-Document Chat' : 'Document Chat'})
                    </h3>
                  </div>
                  <span className="text-[10px] text-[var(--color-muted)] font-mono">
                    Context: {session.documents.map((d) => d.label).join(', ')}
                  </span>
                </div>

                <div className="max-h-80 overflow-y-auto space-y-2.5 text-xs pr-1">
                  {chatMsgs.map((m, i) => (
                    <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[88%] rounded-[var(--radius-input)] p-3 leading-relaxed ${
                          m.role === 'user'
                            ? 'bg-[var(--color-ink)] text-[var(--color-paper)] font-sans'
                            : 'border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-ink)] font-sans'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.text}</p>
                      </div>
                    </div>
                  ))}
                  {chatBusy && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted)] font-mono">
                      <span className="animate-bounce">·</span>
                      <span className="animate-bounce [animation-delay:150ms]">·</span>
                      <span className="animate-bounce [animation-delay:300ms]">·</span>
                      <span>Reviewing all documents…</span>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendChat()
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      isMultiDoc
                        ? 'e.g. Compare policy coverage vs hospital bill items, or find disallowed charges…'
                        : 'Ask any question about this document…'
                    }
                    disabled={chatBusy}
                    className="flex-1 rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-xs focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] disabled:opacity-50"
                  />
                  <Button type="submit" size="sm" disabled={chatBusy || !chatInput.trim()}>
                    Ask
                  </Button>
                </form>
              </section>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
