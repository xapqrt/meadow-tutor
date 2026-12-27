import { useEffect, useState } from "react"
import { MessageCircleQuestion, Loader2 } from "lucide-react"

/** Doubt card: type what confused you, get a step-by-step solve. Keyless (mock provider). */
export type Doubt = { steps: string[]; answer: string }

export function normalizeDoubt(data: unknown): Doubt | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.steps)) return null
  const steps = d.steps.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
  if (typeof d.answer !== "string" || d.answer.trim().length === 0 || steps.length === 0) return null
  return { steps, answer: d.answer.trim() }
}

export function SarvamDoubt() {
  const [q, setQ] = useState("Why does a convex lens focus light but a glass slab only shifts it?")
  const [doubt, setDoubt] = useState<Doubt | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  useEffect(() => { ask() }, [])

  function ask() {
    const question = q.trim()
    if (!question) return
    setBusy(true); setErr(""); setDoubt(null)
    fetch("/api/sarvam/doubt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const n = normalizeDoubt(await r.json())
        if (!n) throw new Error("bad doubt reply")
        setDoubt(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "doubt failed"))
      .finally(() => setBusy(false))
  }

  return (
    <div className="doubt">
      <div className="cheat-head">
        <MessageCircleQuestion aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Doubt solver</span>
      </div>
      <textarea
        className="cheat-notes"
        aria-label="Your doubt"
        placeholder="Jis doubt pe atke ho, likh do"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <button onClick={ask} disabled={busy || !q.trim()} className="chip action">
        {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Solve it
      </button>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {doubt ? (
        <div className="doubt-out">
          <ol className="doubt-steps">
            {doubt.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
          <p className="doubt-answer"><strong>Answer:</strong> {doubt.answer}</p>
        </div>
      ) : null}
    </div>
  )
}
