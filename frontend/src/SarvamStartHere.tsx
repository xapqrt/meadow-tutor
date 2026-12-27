import { useEffect, useState } from "react"
import { Zap, Loader2, RefreshCw } from "lucide-react"

/** Start-here card: the one deterministic next action for this session, from
 *  store signals only (due cards, weakest graded topic, streak, empty deck).
 *  Keyless store math. */
export type SessionStart = {
  due_now: number
  streak_current: number
  streak_best: number
  today_active: boolean
  last_active: string | null
  retention_recent: number | null
  reviews_recent: number
  weakest: string | null
  weakest_accuracy: number | null
  first_action: string
  note: string
}

export function normalizeSessionStart(data: unknown): SessionStart | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const nonNeg = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : -1)
  const due = nonNeg(d.due_now)
  const sc = nonNeg(d.streak_current)
  const sb = nonNeg(d.streak_best)
  const rr = nonNeg(d.reviews_recent)
  if (due < 0 || sc < 0 || sb < 0 || rr < 0) return null
  if (typeof d.today_active !== "boolean") return null
  if (d.last_active !== null && typeof d.last_active !== "string") return null
  const ret = d.retention_recent
  if (ret !== null && (typeof ret !== "number" || !Number.isFinite(ret) || ret < 0 || ret > 100)) return null
  if (d.weakest !== null && typeof d.weakest !== "string") return null
  const wa = d.weakest_accuracy
  if (wa !== null && (typeof wa !== "number" || !Number.isFinite(wa) || wa < 0 || wa > 100)) return null
  if (typeof d.first_action !== "string" || d.first_action.trim() === "") return null
  if (typeof d.note !== "string") return null
  return {
    due_now: due, streak_current: sc, streak_best: sb, today_active: d.today_active,
    last_active: d.last_active, retention_recent: ret, reviews_recent: rr,
    weakest: d.weakest, weakest_accuracy: wa, first_action: d.first_action, note: d.note,
  }
}

export function SarvamStartHere() {
  const [s, setS] = useState<SessionStart | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/starthere")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeSessionStart(await res.json())
      if (!n) throw new Error("start card unreadable")
      setS(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "start card failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="shere">
      <div className="cheat-head">
        <Zap aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Start here</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh start card" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {s ? (
        <div className="shere-body">
          <p className="shere-action" aria-live="polite">{s.first_action}</p>
          <p className="shere-stats">
            Streak {s.streak_current} (best {s.streak_best})
            {s.retention_recent !== null ? ` · 7-day recall ${s.retention_recent}% across ${s.reviews_recent} gradings` : " · no gradings yet"}
            {s.weakest && s.weakest_accuracy !== null ? ` · weakest: ${s.weakest} ${s.weakest_accuracy}%` : ""}
          </p>
          <p className="shere-note">{s.note}</p>
        </div>
      ) : !err ? (
        <p className="recall-err" aria-live="polite">Loading...</p>
      ) : null}
    </div>
  )
}
