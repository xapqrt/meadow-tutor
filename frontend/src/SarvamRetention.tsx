import { useEffect, useState } from "react"
import { Activity, Loader2, RefreshCw } from "lucide-react"

/** Retention trend: per-day recall rate over the last 7 days, oldest first.
 *  Keyless store math. */
export type RetentionDay = { date: string; reviews: number; recalled: number; accuracy: number | null }
export type Retention = { days: RetentionDay[]; reviews: number }

export function normalizeRetention(data: unknown): Retention | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.days) || typeof d.reviews !== "number" || !Number.isFinite(d.reviews) || d.reviews < 0) return null
  const days = d.days.flatMap((x): RetentionDay[] => {
    if (!x || typeof x !== "object") return []
    const r = x as Record<string, unknown>
    if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return []
    const reviews = r.reviews, recalled = r.recalled
    if (typeof reviews !== "number" || !Number.isFinite(reviews) || reviews < 0) return []
    if (typeof recalled !== "number" || !Number.isFinite(recalled) || recalled < 0 || recalled > reviews) return []
    const acc = r.accuracy
    if (reviews === 0) {
      if (acc !== null) return []
      return [{ date: r.date, reviews: 0, recalled: 0, accuracy: null }]
    }
    if (typeof acc !== "number" || !Number.isFinite(acc) || acc < 0 || acc > 100) return []
    return [{ date: r.date, reviews: Math.round(reviews), recalled: Math.round(recalled), accuracy: Math.round(acc) }]
  })
  return { days, reviews: Math.round(d.reviews) }
}


/** Busiest grading day of the last week (1615 fire): the day with the most
 *  gradings in the stored retention rows; ties take the earliest day, and a
 *  week with no gradings names nothing. Pure. */
export function busiestGradingDay(days: RetentionDay[]): RetentionDay | null {
  let best: RetentionDay | null = null
  for (const d of days) {
    if (d.reviews <= 0) continue
    if (!best || d.reviews > best.reviews) best = d
  }
  return best
}

const WDAY = ["S", "M", "T", "W", "T", "F", "S"]

export function SarvamRetention() {
  const [t, setT] = useState<Retention | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/retention")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeRetention(await res.json())
      if (!n) throw new Error("retention unreadable")
      setT(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "retention failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="retc">
      <div className="cheat-head">
        <Activity aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Retention</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh retention" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {t ? (
        t.reviews === 0 ? (
          <p className="muted small">Grade some cards and your daily recall rate shows up here.</p>
        ) : (
          <div className="retc-body">
            <div className="retc-strip" role="img" aria-label="Daily recall rate, last 7 days">
              {t.days.map((d) => {
                const wd = WDAY[new Date(d.date + "T12:00:00").getDay()]
                const h = d.accuracy === null ? 3 : Math.max(3, Math.round(d.accuracy * 0.36))
                return (
                  <div key={d.date} className="retc-col">
                    <div className="retc-bar" style={{ height: `${h}px` }} title={`${d.date}: ${d.accuracy === null ? "no gradings" : d.accuracy + "% of " + d.reviews}`} />
                    <span className="retc-wd">{wd}</span>
                  </div>
                )
              })}
            </div>
            <p className="muted small">{t.reviews} review{t.reviews === 1 ? "" : "s"} graded in the last 7 days, again counts as a lapse.</p>
            {(() => { const b = busiestGradingDay(t.days); return b ? (
              <p className="muted small" aria-label="Busiest grading day">
                Busiest: {new Date(b.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, {b.reviews} grading{b.reviews === 1 ? "" : "s"}.
              </p>
            ) : null })()}
          </div>
        )
      ) : null}
    </div>
  )
}
