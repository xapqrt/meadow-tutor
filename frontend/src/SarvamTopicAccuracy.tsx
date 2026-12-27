import { useEffect, useState } from "react"
import { Crosshair, Loader2, RefreshCw } from "lucide-react"

/** Topic accuracy card: per-topic recall rate from SRS review history.
 *  Keyless store math. Weakest topic first. */
export type TopicAccuracyRow = { topic: string; reviews: number; recalled: number; accuracy: number }
export type TopicAccuracy = { topics: TopicAccuracyRow[]; reviews: number }

export function normalizeTopicAccuracy(data: unknown): TopicAccuracy | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.topics) || typeof d.reviews !== "number" || !Number.isFinite(d.reviews)) return null
  if (d.reviews < 0) return null
  const topics = d.topics.flatMap((t) => {
    if (!t || typeof t !== "object") return []
    const r = t as Record<string, unknown>
    if (typeof r.topic !== "string" || !r.topic) return []
    const reviews = r.reviews, recalled = r.recalled, accuracy = r.accuracy
    if (typeof reviews !== "number" || !Number.isFinite(reviews) || reviews < 0) return []
    if (typeof recalled !== "number" || !Number.isFinite(recalled) || recalled < 0 || recalled > reviews) return []
    if (typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100) return []
    return [{ topic: r.topic, reviews: Math.round(reviews), recalled: Math.round(recalled), accuracy: Math.round(accuracy) }]
  })
  return { topics, reviews: Math.round(d.reviews) }
}

export function SarvamTopicAccuracy() {
  const [t, setT] = useState<TopicAccuracy | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/topicaccuracy")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeTopicAccuracy(await res.json())
      if (!n) throw new Error("accuracy unreadable")
      setT(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "accuracy failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="tacc">
      <div className="cheat-head">
        <Crosshair aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Topic accuracy</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh topic accuracy" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {t ? (
        t.topics.length === 0 ? (
          <p className="muted small">Grade some cards and per-topic recall shows up here, weakest first.</p>
        ) : (
          <div className="tacc-body">
            {t.topics.map((r) => (
              <div key={r.topic} className="tacc-row">
                <span className="tacc-topic">{r.topic}</span>
                <div className="tacc-bar-wrap" role="img" aria-label={`${r.topic}: ${r.accuracy} percent recalled over ${r.reviews} reviews`}>
                  <div className="tacc-bar" style={{ width: `${r.accuracy}%` }} />
                </div>
                <span className="tacc-pct">{r.accuracy}%</span>
                <span className="muted small">{r.reviews} rev</span>
              </div>
            ))}
            <p className="muted small">{t.reviews} review{t.reviews === 1 ? "" : "s"} graded, again counts as a lapse.</p>
          </div>
        )
      ) : null}
    </div>
  )
}
