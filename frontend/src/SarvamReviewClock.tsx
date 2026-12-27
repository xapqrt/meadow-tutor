import { useCallback, useEffect, useState } from "react"
import { Clock, RefreshCw } from "lucide-react"

/** Review clock card: accuracy per 4-hour window of the day (IST) across
 *  all gradings. Tiny windows stay unrated so small samples cannot win.
 *  Read-only, keyless, one GET; answers never shown. */
export type ClockRow = {
  window: string
  total: number
  correct: number
  accuracy: number | null
}

export type ReviewClock = {
  buckets: ClockRow[]
  total: number
  best: string | null
  verdict: string
}

export function normalizeReviewClock(data: unknown): ReviewClock | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.buckets) || d.buckets.length === 0) return null
  const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : -1)
  const rows: ClockRow[] = []
  for (const raw of d.buckets) {
    if (!raw || typeof raw !== "object") return null
    const r = raw as Record<string, unknown>
    const w = typeof r.window === "string" && r.window ? r.window : null
    const total = int(r.total)
    const correct = int(r.correct)
    if (!w || total < 0 || correct < 0 || correct > total) return null
    let acc: number | null = null
    if (r.accuracy !== null) {
      if (typeof r.accuracy === "number" && Number.isFinite(r.accuracy) && r.accuracy >= 0 && r.accuracy <= 100) acc = r.accuracy
      else return null
    }
    rows.push({ window: w, total, correct, accuracy: acc })
  }
  const total = int(d.total)
  const verdict = typeof d.verdict === "string" && d.verdict ? d.verdict : null
  if (total < 0 || !verdict) return null
  const best = d.best === null ? null : typeof d.best === "string" && d.best ? d.best : null
  return { buckets: rows, total, best, verdict }
}

export function SarvamReviewClock() {
  const [data, setData] = useState<ReviewClock | null>(null)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/review-clock")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeReviewClock(await res.json())
      if (!n) throw new Error("clock unreadable")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "clock failed")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  return (
    <div className="hclock">
      <div className="cheat-head">
        <Clock aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Review clock</span>
        <button onClick={() => refresh()} disabled={busy} className="chip" aria-label="Refresh review clock" style={{ marginLeft: "auto" }}>
          {busy ? <span className="spin" aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%" }} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="hclock-body">
          {data.buckets.map(row => (
            <div className="hclock-line" key={row.window}>
              <div className="hclock-top">
                <span className="hclock-win">{row.window}h</span>
                <span className="hclock-acc">{row.accuracy === null ? "n/a" : `${row.accuracy}%`}</span>
              </div>
              <div className="hclock-bar">
                <div className="hclock-fill" style={{ width: `${row.accuracy ?? 0}%` }} />
              </div>
              <span className="hclock-meta">{row.total} reviews - {row.correct} right{row.accuracy === null ? " - too few to judge" : ""}</span>
            </div>
          ))}
          <p className="hclock-note">{data.verdict} - {data.total} gradings total</p>
        </div>
      ) : null}
    </div>
  )
}
