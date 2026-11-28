'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { apiFetch } from '@/lib/api'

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
  // Replaying the same answer must not spend ElevenLabs credits twice.
  const audioCache = useRef<Map<string, string>>(new Map())

  const caseId = pathname.startsWith('/case/') ? pathname.split('/')[2] : ''

  useEffect(() => {
    if (!open || voiceAvailable) return
    apiFetch<{ available: boolean }>('/api/saathi/voice-status')
      .then((s) => setVoiceAvailable(Boolean(s.available)))
      .catch(() => setVoiceAvailable(false))
  }, [open, voiceAvailable])

  // Stop any playback/recording when the drawer closes.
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
          const data = await res.json()
          if (res.ok && data.text) {
            setQuestion(data.text)
          } else {
            setMessages((m) => [...m, { role: 'saathi', text: data.detail || 'Could not hear that. Try again.' }])
          }
        } catch {
          setMessages((m) => [...m, { role: 'saathi', text: 'Could not hear that. Try again.' }])
        } finally {
          setBusy(false)
        }
      }
      mediaRef.current = recorder
      recorder.start()
      setListening(true)
    } catch {
      setMessages((m) => [...m, { role: 'saathi', text: 'Microphone permission is needed to ask by voice.' }])
    }
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault()
    const q = question.trim()
    if (!q || busy) return
    setMessages((m) => [...m, { role: 'user', text: q }])
    setQuestion('')
    setBusy(true)
    try {
      const res = await apiFetch<{ answer: string; mode: string }>('/api/saathi/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q, case_id: caseId }),
      })
      setMessages((m) => [...m, { role: 'saathi', text: res.answer, mode: res.mode }])
    } catch (err) {
      setMessages((m) => [...m, { role: 'saathi', text: err instanceof Error ? err.message : 'Something went wrong.' }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-50 flex h-14 items-center gap-2 rounded-full bg-indigo-700 px-5 text-sm font-semibold text-white shadow-lg shadow-indigo-900/30 transition-transform hover:scale-105"
        aria-label="Open Raahat Saathi chat"
      >
        <span className="text-lg">सा</span> Ask Saathi
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Raahat Saathi">
          <button type="button" aria-label="Close chat" className="absolute inset-0 bg-slate-900/50" onClick={() => { stopAudio(); setOpen(false) }} />
          <div className="relative flex h-[80vh] w-full max-w-md flex-col rounded-t-2xl bg-white shadow-2xl sm:h-[70vh] sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Raahat Saathi</p>
                <p className="text-xs text-slate-500">Answers only from your case data. Never calculates.</p>
              </div>
              <button type="button" onClick={() => { stopAudio(); setOpen(false) }} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
                ✕
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {messages.length === 0 && (
                <div className="rounded-xl bg-indigo-50 p-3 text-xs text-indigo-900">
                  <p className="font-medium">Try asking:</p>
                  <ul className="mt-1 list-inside list-disc space-y-0.5">
                    <li>How much will the family pay for this stay?</li>
                    <li>Which deductions can we challenge?</li>
                    <li>How much interest do we save if we prepay?</li>
                  </ul>
                  {voiceAvailable && (
                    <p className="mt-2 text-indigo-700">Tap the mic to ask in Hindi or English — Saathi replies out loud too.</p>
                  )}
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm ${
                      m.role === 'user' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {m.text}
                    {m.mode === 'offline_fallback' && (
                      <span className="mt-1 block text-[10px] uppercase tracking-wide text-slate-400">offline fallback</span>
                    )}
                    {m.role === 'saathi' && voiceAvailable && (
                      <button
                        type="button"
                        onClick={() => speak(i, m.text)}
                        className="mt-1.5 flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 shadow-sm hover:bg-indigo-50"
                        aria-label={speakingIdx === i ? 'Stop reading aloud' : 'Read this answer aloud'}
                      >
                        {speakingIdx === i ? '■ Stop' : '▶ Listen'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {busy && <div className="text-xs text-slate-400">{listening ? 'Listening…' : 'Saathi is reading your case…'}</div>}
            </div>
            <form onSubmit={ask} className="flex items-center gap-2 border-t border-slate-100 p-3">
              {voiceAvailable && (
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={busy}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg disabled:opacity-40 ${
                    listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                  aria-label={listening ? 'Stop recording' : 'Ask by voice'}
                >
                  {listening ? '■' : '🎙'}
                </button>
              )}
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={caseId ? 'Ask about this case…' : 'Open a case first, then ask…'}
                className="flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm outline-none focus:border-indigo-500"
                aria-label="Ask Saathi a question"
              />
              <button
                type="submit"
                disabled={busy || !question.trim()}
                className="rounded-full bg-indigo-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
