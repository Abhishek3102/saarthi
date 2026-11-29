'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'

// ─── Types ───────────────────────────────────────────────────────────────────

type AgentAction = {
  type: 'navigate' | 'summarise' | 'none'
  href?: string
  reason?: string
}

type Msg = {
  role: 'user' | 'saathi'
  text: string
  mode?: string
  action?: AgentAction
}

// ─── Quick-action chips shown on empty state ──────────────────────────────────

const QUICK_CHIPS = [
  "What's my room rent limit?",
  'What deductions can the insurer make?',
  'Show my funding gap',
  'Start the discharge timer',
  'Explain my insurance policy in simple terms',
  'What can you do?',
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Extract caseId from any /case/[id]/... URL */
function getCaseId(pathname: string): string {
  const parts = pathname.split('/')
  // e.g. ['', 'case', '72c3c…', 'upload']
  if (parts[1] === 'case' && parts[2]) return parts[2]
  return ''
}

// ─── Component ───────────────────────────────────────────────────────────────

export function SaathiDrawer() {
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Msg[]>([])
  const [busy, setBusy] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState(false)
  const [listening, setListening] = useState(false)
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null)

  const pathname = usePathname()
  const router = useRouter()
  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioCache = useRef<Map<string, string>>(new Map())
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const caseId = getCaseId(pathname)

  // ── Voice availability ────────────────────────────────────────────────────

  useEffect(() => {
    if (!open || voiceAvailable) return
    apiFetch<{ available: boolean }>('/api/saathi/voice-status')
      .then((s) => setVoiceAvailable(Boolean(s.available)))
      .catch(() => setVoiceAvailable(false))
  }, [open, voiceAvailable])

  // ── Cleanup on close ──────────────────────────────────────────────────────

  useEffect(() => {
    if (open) return
    audioRef.current?.pause()
    audioRef.current = null
    setSpeakingIdx(null)
    if (mediaRef.current?.state === 'recording') mediaRef.current.stop()
    setListening(false)
  }, [open])

  // ── Auto-scroll to latest message ─────────────────────────────────────────

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, open, busy])

  // ── TTS ───────────────────────────────────────────────────────────────────

  const stopAudio = useCallback(() => {
    audioRef.current?.pause()
    audioRef.current = null
    setSpeakingIdx(null)
  }, [])

  async function speak(idx: number, text: string) {
    if (speakingIdx === idx) { stopAudio(); return }
    stopAudio()
    setSpeakingIdx(idx)
    try {
      let url = audioCache.current.get(text)
      if (!url) {
        const res = await fetch('/api/saathi/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ text }),
        })
        if (!res.ok) throw new Error('Speech failed')
        url = URL.createObjectURL(await res.blob())
        audioCache.current.set(text, url)
      }
      const audio = new Audio(url)
      audioRef.current = audio
      audio.onended = () => setSpeakingIdx(null)
      await audio.play()
    } catch {
      setSpeakingIdx(null)
    }
  }

  // ── Mic ───────────────────────────────────────────────────────────────────

  function startBrowserSpeech(): boolean {
    const SR = (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition
    if (!SR) return false
    try {
      const rec = new SR()
      rec.lang = 'en-IN'
      rec.interimResults = false
      rec.maxAlternatives = 1
      setListening(true)
      rec.onresult = async (ev: any) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim()
        setListening(false)
        if (transcript) {
          setQuestion(transcript)
          await sendQuestion(transcript)
        }
      }
      rec.onerror = () => {
        setListening(false)
        setMessages((prev) => [...prev, { role: 'saathi', text: 'Could not hear you. Please check microphone permissions or type your question.' }])
      }
      rec.onend = () => setListening(false)
      rec.start()
      return true
    } catch {
      setListening(false)
      return false
    }
  }

  async function toggleMic() {
    if (listening) { mediaRef.current?.stop(); setListening(false); return }
    if (!navigator.mediaDevices?.getUserMedia) {
      if (!startBrowserSpeech()) {
        setMessages((prev) => [...prev, { role: 'saathi', text: 'Microphone is not supported in this browser.' }])
      }
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (e) => chunksRef.current.push(e.data)
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setListening(false)
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        if (blob.size < 500) {
          setMessages((prev) => [...prev, { role: 'saathi', text: 'Recording was too short. Hold or speak a little longer.' }])
          return
        }
        setBusy(true)
        try {
          const form = new FormData()
          form.append('file', blob, 'question.webm')
          const res = await fetch('/api/saathi/listen', {
            method: 'POST',
            credentials: 'include',
            body: form,
          })
          if (!res.ok) throw new Error('Speech recognition unavailable')
          const data = (await res.json()) as { text?: string }
          if (data.text) {
            setQuestion(data.text)
            await sendQuestion(data.text)
          }
        } catch {
          if (!startBrowserSpeech()) {
            setMessages((prev) => [...prev, { role: 'saathi', text: 'Voice transcription failed. Please type your question.' }])
          }
        } finally {
          setBusy(false)
        }
      }
      mediaRef.current = recorder
      recorder.start()
      setListening(true)
    } catch {
      setListening(false)
      if (!startBrowserSpeech()) {
        setMessages((prev) => [...prev, { role: 'saathi', text: 'Microphone access denied. Please allow mic permission in your browser.' }])
      }
    }
  }

  // ── Core send ─────────────────────────────────────────────────────────────

  async function sendQuestion(textToSend?: string) {
    const q = (textToSend ?? question).trim()
    if (!q || busy) return
    setQuestion('')
    setMessages((prev) => [...prev, { role: 'user', text: q }])
    setBusy(true)
    try {
      const res = await apiFetch<{ reply: string; mode: string; action?: AgentAction }>(
        '/api/saathi/ask',
        {
          method: 'POST',
          body: JSON.stringify({ question: q, case_id: caseId || undefined }),
        }
      )
      const action = res.action ?? { type: 'none' }
      setMessages((prev) => [
        ...prev,
        { role: 'saathi', text: res.reply ?? 'I could not get a reply.', mode: res.mode, action },
      ])
      // Agentic navigation — execute after showing the message
      if (action.type === 'navigate' && action.href) {
        setTimeout(() => router.push(action.href!), 1200)
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'saathi',
          text: 'I could not connect right now. Please try again or check your vault directly.',
        },
      ])
    } finally {
      setBusy(false)
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <>
      {/* FAB */}
      <div className="fixed bottom-4 right-4 z-50">
        <Button
          type="button"
          onClick={() => setOpen(!open)}
          className="shadow-[var(--shadow-lift)] gap-1.5"
        >
          <span className="font-bold">रा</span>
          <span>{open ? 'Close Saathi' : 'Ask Saarthi'}</span>
        </Button>
      </div>

      {/* Drawer */}
      {open && (
        <aside
          role="dialog"
          aria-label="Saarthi Assistant"
          className="fixed bottom-20 right-4 z-50 flex h-[36rem] w-full max-w-sm flex-col rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] shadow-[var(--shadow-lift)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[var(--color-rule-subtle)] px-4 py-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-ink)] text-xs font-bold text-[var(--color-paper)]">
                रा
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--color-ink)]">Saarthi Assistant</p>
                <p className="text-[11px] text-[var(--color-muted)]">
                  {caseId ? 'Loaded your case · ask anything' : 'Guidance on claims, timers, and rules'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-[var(--radius-sm)] p-1 text-xs text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              aria-label="Close drawer"
            >
              ✕
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {/* Empty state with quick-action chips */}
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 text-[var(--color-ink-2)]">
                  <p className="font-semibold text-[var(--color-ink)]">How can I help your family?</p>
                  <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                    Ask about cashless discharge delays, room rent deductions, debt safety limits, or claim appeal letters. I can also navigate you to any tool.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => sendQuestion(chip)}
                      className="rounded-[var(--radius-pill)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-ink)] hover:border-[var(--color-accent)]/40 transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Chat messages */}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-[var(--radius-input)] p-3 leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                      : 'border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-ink)]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>

                  {/* Action badge for navigate */}
                  {m.role === 'saathi' && m.action?.type === 'navigate' && m.action.href && (
                    <div className="mt-2 flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent-soft)] border border-[var(--color-accent)]/30 px-2.5 py-1 text-[10px] font-semibold text-[var(--color-ink)]">
                      <span>↗</span>
                      <span>Taking you there…</span>
                      <button
                        type="button"
                        onClick={() => router.push(m.action!.href!)}
                        className="ml-auto underline hover:no-underline text-[var(--color-accent-deep)]"
                      >
                        Go now
                      </button>
                    </div>
                  )}

                  {/* TTS button — only shown if voice is set up */}
                  {m.role === 'saathi' && voiceAvailable && (
                    <button
                      type="button"
                      onClick={() => speak(i, m.text)}
                      className="mt-2 text-[10px] font-semibold text-[var(--color-accent-deep)] hover:underline"
                    >
                      {speakingIdx === i ? '■ Stop' : '▶ Listen'}
                    </button>
                  )}
                </div>

                {/* Mode badge for Saathi messages */}
                {m.role === 'saathi' && m.mode && m.mode !== 'live_gateway' && (
                  <span className="mt-0.5 text-[10px] text-[var(--color-muted)] font-mono px-1">
                    {m.mode === 'offline_fallback' ? '⚡ offline' : m.mode}
                  </span>
                )}
              </div>
            ))}

            {/* Typing indicator */}
            {busy && (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted)]">
                <span className="inline-flex gap-0.5">
                  <span className="animate-bounce [animation-delay:0ms]">·</span>
                  <span className="animate-bounce [animation-delay:150ms]">·</span>
                  <span className="animate-bounce [animation-delay:300ms]">·</span>
                </span>
                <span>Thinking…</span>
              </div>
            )}

            {/* Scroll anchor */}
            <div ref={messagesEndRef} />
          </div>

          {/* Input bar */}
          <div className="border-t border-[var(--color-rule-subtle)] p-3 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                sendQuestion()
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Type your question…"
                disabled={busy}
                className="flex-1 rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2 disabled:opacity-50"
              />
              {voiceAvailable && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={toggleMic}
                  className={listening ? 'border-[var(--color-danger)] text-[var(--color-danger-ink)]' : ''}
                >
                  {listening ? 'Stop' : 'Mic'}
                </Button>
              )}
              <Button type="submit" size="sm" disabled={busy || !question.trim()}>
                Send
              </Button>
            </form>
          </div>
        </aside>
      )}
    </>
  )
}
