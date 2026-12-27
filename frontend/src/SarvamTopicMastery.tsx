import { useCallback, useEffect, useState } from "react"
import { RefreshCw, Target } from "lucide-react"

/** Topic mastery card: per-topic progress as seen-vs-total cards, average
 *  interval and lapse count. Read-only, keyless, one GET; answers never
 *  shown. */
export type MasteryRow = {
  topic: string
  cards: number
  seen: number
  mastery_pct: number
  avg_interval_days: number
  lapses: number
}

export type TopicMastery = {
  topics: MasteryRow[]
  total_cards: number
  total_seen: number
}

export function normalizeTopicMastery(data: unknown): TopicMastery | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.topics)) return null
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : -1)
  const rows: MasteryRow[] = []
  for (const raw of d.topics) {
    if (!raw || typeof raw !== "object") return null
    const r = raw as Record<string, unknown>
    const topic = typeof r.topic === "string" && r.topic ? r.topic : null
    const cards = num(r.cards)
    const seen = num(r.seen)
    const pct = num(r.mastery_pct)
    const avg = num(r.avg_interval_days)
    const lapses = num(r.lapses)
    if (!topic || cards < 0 || seen < 0 || pct < 0 || pct > 100 || avg < 0 || lapses < 0) return null
    if (seen > cards) return null
    rows.push({ topic, cards, seen, mastery_pct: pct, avg_interval_days: avg, lapses })
  }
  const total = num(d.total_cards)
  const totalSeen = num(d.total_seen)
  if (total < 0 || totalSeen < 0) return null
  return { topics: rows, total_cards: total, total_seen: totalSeen }
}

export function SarvamTopicMastery() {
  const [data, setData] = useState<TopicMastery | null>(null)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/topic-mastery")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeTopicMastery(await res.json())
      if (!n) throw new Error("mastery unreadable")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "mastery failed")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  return (
    <div className="tmas">
      <div className="cheat-head">
        <Target aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Topic mastery</span>
        <button onClick={() => refresh()} disabled={busy} className="chip" aria-label="Refresh topic mastery" style={{ marginLeft: "auto" }}>
          {busy ? <span className="spin" aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%" }} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="tmas-body">
          {data.topics.length === 0 ? (
            <p className="tmas-note">No topics yet.</p>
          ) : (
            <div className="tmas-rows">
              {data.topics.map(row => (
                <div className="tmas-line" key={row.topic}>
                  <div className="tmas-top">
                    <span className="tmas-topic">{row.topic}</span>
                    <span className="tmas-pct">{row.mastery_pct}%</span>
                  </div>
                  <div className="tmas-bar">
                    <div className="tmas-fill" style={{ width: `${row.mastery_pct}%` }} />
                  </div>
                  <span className="tmas-meta">{row.seen} of {row.cards} seen · avg {row.avg_interval_days}d · {row.lapses} lapses</span>
                </div>
              ))}
            </div>
          )}
          <p className="tmas-note">{data.total_seen} of {data.total_cards} cards seen overall</p>
        </div>
      ) : null}
    </div>
  )
}
