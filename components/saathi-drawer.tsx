'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { apiFetch } from '@/lib/api'
import { Button } from '@/components/ui/button'

type Msg = { role: 'user' | 'saathi'; text: string; mode?: string }

export function SaathiDrawer() {
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Msg[]>([])
  const [busy, setBusy] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState(false)
  const [listening, setListening] = useState(false)
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null)
  const pathname = usePathname()

  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioCache = useRef<Map<string, string>>(new Map())

  const caseId = pathname.startsWith('/case/') ? pathname.split('/')[2] : ''

  useEffect(() => {
    if (!open || voiceAvailable) return
    apiFetch<{ available: boolean }>('/api/saathi/voice-status')
      .then((s) => setVoiceAvailable(Boolean(s.available)))
      .catch(() => setVoiceAvailable(false))
  }, [open, voiceAvailable])

  useEffect(() => {
    if (open) return
    audioRef.current?.pause()
    audioRef.current = null
    setSpeakingIdx(null)
    if (mediaRef.current?.state === 'recording') mediaRef.current.stop()
    setListening(false)
  }, [open])

  const stopAudio = useCallback(() => {
    audioRef.current?.pause()
    audioRef.current = null
    setSpeakingIdx(null)
  }, [])

  async function speak(idx: number, text: string) {
    if (speakingIdx === idx) {
      stopAudio()
      return
    }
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

  async function toggleMic() {
    if (listening) {
      mediaRef.current?.stop()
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
        if (blob.size < 1000) return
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
          // Keep manual text input active
        } finally {
          setBusy(false)
        }
      }
      mediaRef.current = recorder
      recorder.start()
      setListening(true)
    } catch {
      setListening(false)
    }
  }

  async function sendQuestion(textToSend?: string) {
    const q = (textToSend ?? question).trim()
    if (!q || busy) return
    setQuestion('')
    setMessages((prev) => [...prev, { role: 'user', text: q }])
    setBusy(true)
    try {
      const res = await apiFetch<{ reply: string; mode: string }>('/api/saathi/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q, case_id: caseId || undefined }),
      })
      setMessages((prev) => [...prev, { role: 'saathi', text: res.reply, mode: res.mode }])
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

  return (
    <>
      <div className="fixed bottom-4 right-4 z-50">
        <Button
          type="button"
          onClick={() => setOpen(!open)}
          className="shadow-[var(--shadow-lift)]"
        >
          <span className="font-bold">रा</span>
          <span>{open ? 'Close Saathi' : 'Ask Saarthi'}</span>
        </Button>
      </div>

      {open && (
        <aside
          role="dialog"
          aria-label="Saarthi Assistant"
          className="fixed bottom-20 right-4 z-50 flex h-[32rem] w-full max-w-sm flex-col rounded-[var(--radius-card)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] shadow-[var(--shadow-lift)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--color-rule-subtle)] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-ink)] text-xs font-bold text-[var(--color-paper)]">
                रा
              </span>
              <div>
                <p className="text-xs font-bold text-[var(--color-ink)]">Saarthi Assistant</p>
                <p className="text-[11px] text-[var(--color-muted)]">Guidance on claims, timers, and rules</p>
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

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {messages.length === 0 && (
              <div className="rounded-[var(--radius-input)] border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] p-3 text-[var(--color-ink-2)]">
                <p className="font-semibold text-[var(--color-ink)]">How can I help your family?</p>
                <p className="mt-1 text-[11px] text-[var(--color-muted)]">
                  Ask about cashless discharge delays, room rent proportionate deductions, debt safety limits, or claim appeal letters.
                </p>
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-[var(--radius-input)] p-3 leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                      : 'border border-[var(--color-rule-subtle)] bg-[var(--color-paper-2)] text-[var(--color-ink)]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.role === 'saathi' && voiceAvailable && (
                    <button
                      type="button"
                      onClick={() => speak(i, m.text)}
                      className="mt-2 text-[10px] font-semibold text-[var(--color-accent-deep)] hover:underline"
                    >
                      {speakingIdx === i ? 'Stop listening' : 'Listen'}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="text-[11px] text-[var(--color-muted)] animate-pulse">
                Thinking…
              </div>
            )}
          </div>

          <div className="border-t border-[var(--color-rule-subtle)] p-3">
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
                className="flex-1 rounded-[var(--radius-input)] border border-[var(--color-rule)] bg-[var(--color-surface-white)] px-3 py-2 text-xs text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-focus)] focus-visible:outline-offset-2"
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
