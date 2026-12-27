import { useEffect, useState } from "react"
import { CalendarCheck, Loader2, RefreshCw } from "lucide-react"

/** Weekly digest: one Sunday-style self-review composed from the same verified
 *  card sources (retention, streak, topic accuracy). Keyless store math. */
export type WeekAgg = { reviews: number; recalled: number; accuracy: number | null; active_days: number }
export type TopicRow = { topic: string; reviews: number; recalled: number; accuracy: number }
export type WeeklyDigest = {
  week_start: string; week_end: string
  this_week: WeekAgg; prev_week: WeekAgg
  delta_accuracy: number | null
  streak: { current: number; best: number; active_days: number; last_active: string | null; today_active: boolean }
  weakest: TopicRow | null; best: TopicRow | null
}

export function normalizeWeeklyDigest(data: unknown): WeeklyDigest | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.week_start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.week_start)) return null
  if (typeof d.week_end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.week_end)) return null
    const n = (x: unknown): number | null => typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.round(x) : null
  const agg = (v: unknown): WeekAgg | null => {
    if (!v || typeof v !== "object") return null
    const a = v as Record<string, unknown>
    const reviews = n(a.reviews), recalled = n(a.recalled), ad = n(a.active_days)
    if (reviews === null || recalled === null || ad === null || recalled > reviews) return null
    const acc = a.accuracy
    if (reviews === 0) { if (acc !== null) return null; return { reviews, recalled, accuracy: null, active_days: ad } }
    if (typeof acc !== "number" || !Number.isFinite(acc) || acc < 0 || acc > 100) return null
    return { reviews, recalled, accuracy: Math.round(acc), active_days: ad }
  }
  const tw = agg(d.this_week), pw = agg(d.prev_week)
  if (!tw || !pw) return null
  if (d.delta_accuracy !== null && (typeof d.delta_accuracy !== "number" || !Number.isFinite(d.delta_accuracy))) return null
  const st = d.streak
  if (!st || typeof st !== "object") return null
  const s = st as Record<string, unknown>
  if (typeof s.current !== "number" || typeof s.best !== "number" || typeof s.active_days !== "number") return null
  if (s.current < 0 || s.best < 0 || s.active_days < 0) return null
  const row = (v: unknown): TopicRow | null => {
    if (!v || typeof v !== "object") return null
    const r = v as Record<string, unknown>
    if (typeof r.topic !== "string" || !r.topic.trim()) return null
    const rev = n(r.reviews), rec = n(r.recalled), acc = n(r.accuracy)
    if (rev === null || rec === null || acc === null || rec > rev || rev === 0 || acc < 0 || acc > 100) return null
    return { topic: r.topic, reviews: rev, recalled: rec, accuracy: acc }
  }
  return {
    week_start: d.week_start, week_end: d.week_end,
    this_week: tw, prev_week: pw,
    delta_accuracy: d.delta_accuracy === null ? null : Math.round(d.delta_accuracy as number),
    streak: { current: s.current, best: s.best, active_days: s.active_days, last_active: null, today_active: !!s.today_active },
    weakest: row(d.weakest), best: row(d.best),
  }
}

export function SarvamWeeklyDigest() {
  const [t, setT] = useState<WeeklyDigest | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/weeklydigest")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeWeeklyDigest(await res.json())
      if (!n) throw new Error("weekly digest unreadable")
      setT(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "weekly digest failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const tw = t?.this_week
  return (
    <div className="wdig">
      <div className="cheat-head">
        <CalendarCheck aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Weekly digest</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh weekly digest" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {t && tw ? (
        tw.reviews === 0 && t.streak.active_days === 0 ? (
          <p className="muted small">No gradings in the last two weeks yet. The Sunday digest fills in once you review cards.</p>
        ) : (
          <div className="wdig-body">
            <p className="wdig-line">
              {tw.accuracy === null ? "No gradings this week." : `This week: ${tw.accuracy}% recall over ${tw.reviews} review${tw.reviews === 1 ? "" : "s"}`}
              {t.delta_accuracy === null
                ? " (last week: no gradings to compare)."
                : ` ${t.delta_accuracy >= 0 ? "up" : "down"} ${Math.abs(t.delta_accuracy)} pts vs last week.`}
            </p>
            <ul className="wdig-rows">
              <li>Active days: {tw.active_days} this week, {t.streak.best}-day best streak</li>
              {t.weakest ? <li className="wdig-weak">Top fix: revise {t.weakest.topic} first ({t.weakest.accuracy}% over {t.weakest.reviews} review{t.weakest.reviews === 1 ? "" : "s"})</li> : null}
              {t.best ? <li className="wdig-best">Holding best: {t.best.topic} ({t.best.accuracy}%)</li> : null}
            </ul>
            <p className="muted small">Same numbers as the retention, streak and accuracy cards. Window: {t.week_start} to {t.week_end}.</p>
          </div>
        )
      ) : null}
    </div>
  )
}
