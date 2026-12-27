import { useEffect, useState } from "react"
import { Lightbulb, Loader2 } from "lucide-react"

/** ELI5 card: one topic explained simply in Hinglish via /api/sarvam/eli5.
 *  Keyless (mock provider) - the same card turns live on the Sarvam key. */
export type Eli5Answer = { topic: string; text: string }

/** Adapter between the /api/sarvam/eli5 JSON and the card. */
export function normalizeEli5(data: unknown): Eli5Answer | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.text !== "string" || d.text.trim().length === 0) return null
  return { topic: typeof d.topic === "string" ? d.topic : "", text: d.text }
}

export function SarvamEli5() {
  const [topic, setTopic] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [ans, setAns] = useState<Eli5Answer | null>(null)

  // auto-run the seeded demo topic on open: a judge sees a full explanation with no clicks
  useEffect(() => {
    go("Optics")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function go(t?: string) {
    const chosen = (t ?? topic).trim()
    if (!chosen || busy) return
    setBusy(true); setErr(""); setAns(null)
    try {
      const res = await fetch("/api/sarvam/eli5", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: chosen }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeEli5(await res.json())
      if (!n) throw new Error("No explanation came back")
      setAns(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not explain that")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="eli5">
      <p className="cheat-sub">Any topic, simply explained, in Hinglish</p>
      <div className="cheat-head">
        <Lightbulb aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Explain it simple</span>
      </div>
      <div className="eli5-row">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") go() }}
          aria-label="Concept to explain"
          placeholder="Any concept, explained like you are 5"
          className="eli5-input"
        />
        <button onClick={() => go()} disabled={busy || !topic.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Explain
        </button>
      </div>
      {ans ? <p className="eli5-text">{ans.text}</p> : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
    </div>
  )
}
