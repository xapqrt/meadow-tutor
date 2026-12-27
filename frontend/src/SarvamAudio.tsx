import { useState } from "react"
import { AudioLines, Loader2 } from "lucide-react"

/** Daily audio revision card: the 5-minute spoken recap of what is due today.
 *  Keyless (mock provider) - the same card streams live Bulbul audio once the key lands. */
export type AudioClip = { audio_base64: string; format: string }
export type DailyAudio = { lines: string[]; audio: AudioClip | null; cards: string[] }

/** Adapter between the /api/sarvam/daily-audio JSON and the card. Junk-tolerant on purpose:
 *  the mock and the live Sarvam reply flow through this same path. */
export function normalizeDailyAudio(data: unknown): DailyAudio | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const lines = Array.isArray(d.lines) ? d.lines.filter((l): l is string => typeof l === "string" && l.trim().length > 0) : []
  const cards = Array.isArray(d.cards) ? d.cards.filter((c): c is string => typeof c === "string" && c.trim().length > 0) : []
  let audio: AudioClip | null = null
  if (d.audio && typeof d.audio === "object") {
    const a = d.audio as Record<string, unknown>
    if (typeof a.audio_base64 === "string" && a.audio_base64.length > 0 &&
        typeof a.format === "string" && a.format.length > 0) {
      audio = { audio_base64: a.audio_base64, format: a.format }
    }
  }
  if (lines.length === 0 && !audio) return null
  return { lines, audio, cards }
}

export function SarvamAudio() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [data, setData] = useState<DailyAudio | null>(null)

  async function go() {
    setBusy(true); setErr(""); setData(null)
    try {
      const res = await fetch("/api/sarvam/daily-audio")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDailyAudio(await res.json())
      if (!n) throw new Error("No revision came back")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not build the revision")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="saud">
      <div className="cheat-head">
        <AudioLines aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Daily audio revision</span>
      </div>
      {!data ? (
        <button onClick={go} disabled={busy} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Load today&apos;s 5-minute recap
        </button>
      ) : (
        <div className="saud-body">
          {data.audio ? (
            <audio controls preload="none"
              src={"data:audio/" + data.audio.format + ";base64," + data.audio.audio_base64} />
          ) : null}
          <ul className="saud-lines">
            {data.lines.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
          {data.cards.length ? (
            <p className="saud-cards">Built from: {data.cards.join(", ")}</p>
          ) : null}
          <button onClick={go} disabled={busy} className="chip action">Refresh</button>
        </div>
      )}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
    </div>
  )
}
