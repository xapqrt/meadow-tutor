import { useEffect, useState } from "react"
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react"

/** Trouble cards: leech detection from SRS review history. Keyless store math. */
export type TroubleRow = { key: string; topic: string; question: string; lapses: number; reviews: number }
export type Trouble = { cards: TroubleRow[]; lapses: number }

export function normalizeTrouble(data: unknown): Trouble | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.cards) || typeof d.lapses !== "number" || !Number.isFinite(d.lapses) || d.lapses < 0) return null
  const cards = d.cards.flatMap((c) => {
    if (!c || typeof c !== "object") return []
    const r = c as Record<string, unknown>
    if (typeof r.key !== "string" || !r.key) return []
    if (typeof r.topic !== "string" || !r.topic) return []
    if (typeof r.question !== "string" || !r.question) return []
    const lapses = r.lapses, reviews = r.reviews
    if (typeof lapses !== "number" || !Number.isFinite(lapses) || lapses < 1) return []
    if (typeof reviews !== "number" || !Number.isFinite(reviews) || reviews < lapses) return []
    return [{ key: r.key, topic: r.topic, question: r.question, lapses: Math.round(lapses), reviews: Math.round(reviews) }]
  })
  return { cards, lapses: Math.round(d.lapses) }
}

export function SarvamTrouble() {
  const [t, setT] = useState<Trouble | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/trouble")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeTrouble(await res.json())
      if (!n) throw new Error("trouble unreadable")
      setT(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "trouble failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="tcard">
      <div className="cheat-head">
        <AlertTriangle aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Trouble cards</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh trouble cards" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {t ? (
        t.cards.length === 0 ? (
          <p className="muted small">Cards that keep tripping you land here once they lapse.</p>
        ) : (
          <div className="tcard-body">
            {t.cards.map((r) => (
              <div key={r.key} className="tcard-row">
                <span className="tcard-topic">{r.topic}</span>
                <span className="tcard-q">{r.question}</span>
                <span className="tcard-n">{r.lapses} lapse{r.lapses === 1 ? "" : "s"} / {r.reviews} rev</span>
              </div>
            ))}
            <p className="muted small">{t.lapses} lapse{t.lapses === 1 ? "" : "s"} across the deck, worst first.</p>
          </div>
        )
      ) : null}
    </div>
  )
}
