import { useState } from "react"
import { Volume2, Loader2 } from "lucide-react"
import type { AudioClip } from "./SarvamAudio"

/** Audio flashcards card: every card as one spoken prompt for the commute.
 *  Keyless (mock provider) - the same card streams live Bulbul audio once the key lands. */
export type AudioFlashcard = { key: string; audio: AudioClip }
export type AudioFlashcards = { flashcards: AudioFlashcard[] }

/** Adapter between the /api/sarvam/audio-flashcards JSON and the card. Junk-tolerant:
 *  rows without a usable clip are dropped, not crashed on. */
export function normalizeAudioFlashcards(data: unknown): AudioFlashcards {
  if (!data || typeof data !== "object") return { flashcards: [] }
  const d = data as Record<string, unknown>
  const rows = Array.isArray(d.flashcards) ? d.flashcards : []
  const flashcards: AudioFlashcard[] = []
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const r = row as Record<string, unknown>
    if (typeof r.key !== "string" || r.key.trim().length === 0) continue
    const a = r.audio as Record<string, unknown> | undefined
    if (!a || typeof a !== "object") continue
    if (typeof a.audio_base64 !== "string" || a.audio_base64.length === 0) continue
    if (typeof a.format !== "string" || a.format.length === 0) continue
    flashcards.push({ key: r.key, audio: { audio_base64: a.audio_base64, format: a.format } })
  }
  return { flashcards }
}

export function SarvamAudioFlashcards() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [cards, setCards] = useState<AudioFlashcards | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)

  async function go() {
    setBusy(true); setErr(""); setCards(null)
    try {
      const res = await fetch("/api/sarvam/audio-flashcards")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeAudioFlashcards(await res.json())
      if (n.flashcards.length === 0) throw new Error("No flashcards came back")
      setCards(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not build the audio flashcards")
    } finally {
      setBusy(false)
    }
  }

  function play(key: string, clip: AudioClip) {
    const url = "data:audio/" + clip.format + ";base64," + clip.audio_base64
    const el = new Audio(url)
    setPlaying(key)
    el.onended = () => setPlaying(null)
    el.onerror = () => setPlaying(null)
    el.play()
  }

  return (
    <div className="saud">
      <div className="cheat-head">
        <Volume2 aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Audio flashcards</span>
      </div>
      {!cards ? (
        <button onClick={go} disabled={busy} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Load spoken cards
        </button>
      ) : (
        <div className="saud-body">
          <ul className="saud-lines">
            {cards.flashcards.map((f) => (
              <li key={f.key} className="saud-row">
                <button onClick={() => play(f.key, f.audio)} className="chip tiny" aria-label={"play " + f.key}>
                  {playing === f.key ? <Volume2 aria-hidden="true" size={12} /> : <Volume2 aria-hidden="true" size={12} />}
                </button>
                <span>{f.key}</span>
              </li>
            ))}
          </ul>
          <button onClick={go} disabled={busy} className="chip action">Refresh</button>
        </div>
      )}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
    </div>
  )
}
