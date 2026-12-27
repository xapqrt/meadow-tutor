import { useEffect, useState } from "react"
import { CalendarClock, Gauge, Loader2, RefreshCw } from "lucide-react"
import { normalizeCountdown, type Countdown } from "./SarvamCountdown"

/** Deck readiness card: how strong the deck is, straight from SRS interval
 *  state. Fledgling = interval 0 (new or just lapsed), settling = 1-6 days,
 *  solid = 7-29, locked-in = 30+. Weighted readiness percent and a level
 *  label; keyless store math. */
export type DeckReadiness = {
  total: number
  fledgling: number
  settling: number
  solid: number
  locked_in: number
  readiness_pct: number
  level: string
  avg_interval: number
}

const LEVELS = ["Just started", "Taking shape", "Getting solid", "Exam ready"]

export function normalizeDeckReadiness(data: unknown): DeckReadiness | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const nonNeg = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : -1)
  const total = nonNeg(d.total)
  const fl = nonNeg(d.fledgling)
  const se = nonNeg(d.settling)
  const so = nonNeg(d.solid)
  const li = nonNeg(d.locked_in)
  if (total < 0 || fl < 0 || se < 0 || so < 0 || li < 0) return null
  if (fl + se + so + li !== total) return null
  const pct = d.readiness_pct
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0 || pct > 100) return null
  if (typeof d.level !== "string" || !LEVELS.includes(d.level)) return null
  const avg = d.avg_interval
  if (typeof avg !== "number" || !Number.isFinite(avg) || avg < 0 || avg > 3650) return null
  return { total, fledgling: fl, settling: se, solid: so, locked_in: li, readiness_pct: pct, level: d.level, avg_interval: avg }
}

/** The one-line exam chip the readiness card shows in its head: read-only
 *  GET /api/sarvam/countdown readback, folded in from the standalone countdown
 *  card. Nothing pinned, junk data, or a past date -> no chip. */
export function examChipLabel(cd: Countdown | null): string | null {
  if (!cd || !Number.isFinite(cd.days_left) || cd.days_left < 0) return null
  return `${cd.exam} in ${cd.days_left} day${cd.days_left === 1 ? "" : "s"}`
}

export function SarvamReadiness() {
  const [s, setS] = useState<DeckReadiness | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [cd, setCd] = useState<Countdown | null>(null)

  async function refresh() {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/readiness")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDeckReadiness(await res.json())
      if (!n) throw new Error("readiness card unreadable")
      setS(n)
      try {
        const c = await fetch("/api/sarvam/countdown")
        setCd(c.ok ? normalizeCountdown(await c.json()) : null)
      } catch {
        setCd(null)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "readiness card failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const seg = s && s.total > 0
    ? [
        { w: (s.fledgling / s.total) * 100, cls: "ready-f", label: "fledgling" },
        { w: (s.settling / s.total) * 100, cls: "ready-s", label: "settling" },
        { w: (s.solid / s.total) * 100, cls: "ready-m", label: "solid" },
        { w: (s.locked_in / s.total) * 100, cls: "ready-l", label: "locked-in" },
      ].filter(x => x.w > 0)
    : []

  const chip = examChipLabel(cd)
  return (
    <div className="ready">
      <div className="cheat-head">
        <Gauge aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Deck readiness</span>
        {chip ? <span className="chip" aria-label="Exam countdown"><CalendarClock aria-hidden="true" size={12} /> {chip}</span> : null}
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh readiness card" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {s ? (
        <div className="ready-body">
          <p className="ready-level">{s.level} · {s.readiness_pct}% ready</p>
          <div className="ready-bar" role="img" aria-label="Deck interval mix">
            {seg.map(x => <span key={x.cls} className={x.cls} style={{ width: `${x.w}%` }} />)}
          </div>
          <p className="ready-rows">
            {s.fledgling} fledgling · {s.settling} settling · {s.solid} solid · {s.locked_in} locked-in
          </p>
          <p className="ready-avg">Average interval {s.avg_interval} day{s.avg_interval === 1 ? "" : "s"}</p>
        </div>
      ) : !err ? (
        <p className="recall-err" aria-live="polite">Loading...</p>
      ) : null}
    </div>
  )
}
