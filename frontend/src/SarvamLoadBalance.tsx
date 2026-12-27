import { useEffect, useState } from "react"
import { CalendarClock, Loader2, RefreshCw } from "lucide-react"

/** Revision load balancer: the day's minutes split by heatmap weakness and exam proximity. */
export type LBRow = { topic: string; minutes: number }
export type LBPlan = { allocations: LBRow[]; total: number; exam_days: number }

export function normalizeLBPlan(data: unknown): LBPlan | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  if (!Array.isArray(d.allocations)) return null
  const allocations: LBRow[] = []
  for (const x of d.allocations) {
    if (!x || typeof x !== "object") return null
    const r = x as Record<string, unknown>
    if (typeof r.topic !== "string" || !r.topic) return null
    if (typeof r.minutes !== "number" || !Number.isFinite(r.minutes) || r.minutes < 0) return null
    allocations.push({ topic: r.topic, minutes: Math.round(r.minutes) })
  }
  if (allocations.length > 0 && allocations.reduce((a, r) => a + r.minutes, 0) !== Math.round(d.total)) return null
  return {
    allocations,
    total: Math.round(d.total),
    exam_days: typeof d.exam_days === "number" && d.exam_days >= 1 ? Math.round(d.exam_days) : 30,
  }
}

export function SarvamLoadBalance() {
  const [p, setP] = useState<LBPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [mins, setMins] = useState("45")

  async function load(m = mins) {
    setBusy(true); setErr("")
    try {
      const res = await fetch(`/api/sarvam/revision-plan?minutes=${encodeURIComponent(m)}`)
      if (!res.ok) throw new Error(res.statusText)
      const norm = normalizeLBPlan(await res.json())
      if (!norm) throw new Error("plan unreadable")
      setP(norm)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "plan failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="lbc">
      <div className="cheat-head">
        <CalendarClock aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Revision plan</span>
        <span className="lbc-budget">
          <input className="lbc-input" type="number" min={5} max={480} value={mins}
            aria-label="Minutes to plan" onChange={(e) => setMins(e.target.value)} />
          <button onClick={() => load()} disabled={busy} className="chip" aria-label="Rebalance the day's plan">
            {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Plan
          </button>
        </span>
      </div>
      {err ? <p className="lbc-err" aria-live="polite">{err}</p> : null}
      {!err && p && p.allocations.length === 0 ? (
        <p className="lbc-empty">No revision load yet. The plan appears once the heatmap has topics.</p>
      ) : null}
      {!err && p && p.allocations.length > 0 ? (
        <>
          <ul className="lbc-list">
            {p.allocations.map((r, i) => (
              <li key={r.topic} className="lbc-row">
                <span className="lbc-topic">{r.topic}</span>
                <span className="lbc-bar"><span className="lbc-fill" style={{ width: `${p.total > 0 ? Math.round((r.minutes / p.total) * 100) : 0}%` }} /></span>
                <span className="lbc-min">{r.minutes} min</span>
                {i === 0 ? <span className="lbc-first">top</span> : null}
              </li>
            ))}
          </ul>
          <p className="lbc-sum">{p.total} min across {p.allocations.length} topics, exam in {p.exam_days} days</p>
        </>
      ) : null}
    </div>
  )
}
