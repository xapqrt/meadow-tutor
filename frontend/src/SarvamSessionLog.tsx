import { useEffect, useState } from "react"
import { Activity, Loader2, RefreshCw } from "lucide-react"

/** Study-session log: today's grading sessions (split on quiet gaps) checked
 *  against a daily target, plus a 7-day strip. Keyless store math. */
export type SessionRow = { start: string; end: string; gradings: number; recalled: number; minutes: number }
export type DayRow = { date: string; reviews: number }
export type SessionLog = {
  date: string; target: number; reviews_today: number; remaining: number; pct: number
  sessions: SessionRow[]; days: DayRow[]
}

export function normalizeSessionLog(data: unknown): SessionLog | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return null
  const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0
  if (!isInt(d.target) || d.target < 1 || d.target > 1000) return null
  if (!isInt(d.reviews_today)) return null
  if (!isInt(d.remaining) || d.remaining !== Math.max(0, d.target - d.reviews_today)) return null
  if (!isInt(d.pct) || d.pct < 0 || d.pct > 100) return null
  const sess = (v: unknown): SessionRow | null => {
    if (!v || typeof v !== "object") return null
    const s = v as Record<string, unknown>
    if (typeof s.start !== "string" || typeof s.end !== "string") return null
    const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/
    if (!TS.test(s.start)) return null
    if (!TS.test(s.end)) return null
    if (s.end < s.start) return null
    if (!isInt(s.gradings) || s.gradings < 1) return null
    if (!isInt(s.recalled) || s.recalled > s.gradings) return null
    if (!isInt(s.minutes)) return null
    return { start: s.start, end: s.end, gradings: s.gradings, recalled: s.recalled, minutes: s.minutes }
  }
  const day = (v: unknown): DayRow | null => {
    if (!v || typeof v !== "object") return null
    const r = v as Record<string, unknown>
    if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null
    if (!isInt(r.reviews)) return null
    return { date: r.date, reviews: r.reviews }
  }
  if (!Array.isArray(d.sessions) || !Array.isArray(d.days)) return null
  const sessions: SessionRow[] = []
  for (const s of d.sessions) { const row = sess(s); if (!row) return null; sessions.push(row) }
  const days: DayRow[] = []
  for (const r of d.days) { const row = day(r); if (!row) return null; days.push(row) }
  if (days.length && days[days.length - 1].date !== d.date) return null
  const todayReviews = sessions.reduce((n, s) => n + s.gradings, 0)
  if (todayReviews !== d.reviews_today) return null
  return { date: d.date, target: d.target, reviews_today: d.reviews_today, remaining: d.remaining, pct: d.pct, sessions, days }
}

export function SarvamSessionLog() {
  const [t, setT] = useState<SessionLog | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [target, setTarget] = useState("50")

  async function refresh(tq?: string) {
    setBusy(true); setErr("")
    try {
      const q = tq ? `?target=${encodeURIComponent(tq)}` : ""
      const res = await fetch(`/api/sarvam/sessionlog${q}`)
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeSessionLog(await res.json())
      if (!n) throw new Error("session log unreadable")
      setT(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "session log failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const max = Math.max(1, ...(t?.days.map(d => d.reviews) ?? [1]))
  return (
    <div className="slog">
      <div className="cheat-head">
        <Activity aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Study sessions</span>
        <button onClick={() => refresh()} disabled={busy} className="chip" aria-label="Refresh study sessions" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {t ? (
        <div className="slog-body">
          <p className="slog-line">
            {t.reviews_today === 0
              ? "No cards graded today yet."
              : `Today: ${t.reviews_today} of ${t.target} cards (${t.pct}%)${t.remaining > 0 ? `, ${t.remaining} to go` : ", target met"}.`}
          </p>
          <div className="slog-bar" aria-hidden="true"><span style={{ width: `${t.pct}%` }} /></div>
          {t.sessions.length ? (
            <ul className="slog-rows">
              {t.sessions.map((s, i) => (
                <li key={i}>
                  {s.start.slice(11, 16)}, {s.gradings} card{s.gradings === 1 ? "" : "s"} graded
                  {s.minutes > 0 ? ` over ${s.minutes} min` : ""}
                  {s.recalled < s.gradings ? `, ${s.gradings - s.recalled} lapsed` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Sessions split on 30-minute gaps. Daily target: {t.target} cards.</p>
          )}
          <div className="slog-days" role="img" aria-label="Cards graded per day, last 7 days">
            {t.days.map(d => (
              <div key={d.date} className="slog-day" title={`${d.date}: ${d.reviews}`}>
                <span style={{ height: `${Math.round(100 * d.reviews / max)}%` }} />
              </div>
            ))}
          </div>
          <form className="slog-target" onSubmit={e => { e.preventDefault(); refresh(target) }}>
            <label htmlFor="slog-target-input">Daily target</label>
            <input id="slog-target-input" inputMode="numeric" value={target}
              onChange={e => setTarget(e.target.value.replace(/[^0-9]/g, ""))} className="slog-input" />
            <button type="submit" className="chip" disabled={busy}>Set</button>
          </form>
        </div>
      ) : null}
    </div>
  )
}
