import { useEffect, useState } from "react"
import { Loader2, RefreshCw, TrendingUp } from "lucide-react"

/** Exam run-rate projector: required daily card rate vs last week pace,
 *  with the shortfall. Keyless store math. */
export type RunRate = { required_daily: number | null; current_daily: number; verdict: string; shortfall: number; note: string; exam_days: number; cards_seen: number; cards_last_week: number; target_cards: number }

export function normalizeRunRate(data: unknown): RunRate | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const v = d.verdict
  if (v !== "on track" && v !== "behind") return null
  const rd = d.required_daily as number | null
  if (rd !== null && (!Number.isFinite(rd) || rd < 0)) return null
  const cur = d.current_daily as number
  if (!Number.isFinite(cur)) return null
  const short = d.shortfall as number
  if (!Number.isFinite(short) || short < 0) return null
  for (const k of ["exam_days", "cards_seen", "cards_last_week", "target_cards"] as const) {
    const val = d[k] as number
    if (!Number.isFinite(val) || val < 0) return null
  }
  if (typeof d.note !== "string") return null
  return {
    required_daily: rd === null ? null : Math.round(rd),
    current_daily: Math.round(cur * 10) / 10,
    verdict: v, shortfall: Math.round(short), note: d.note,
    exam_days: Math.round(d.exam_days as number), cards_seen: Math.round(d.cards_seen as number),
    cards_last_week: Math.round(d.cards_last_week as number), target_cards: Math.round(d.target_cards as number),
  }
}

export function SarvamRunRate() {
  const [m, setM] = useState<RunRate | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [target, setTarget] = useState("300")

  async function load(t?: string) {
    setBusy(true); setErr("")
    try {
      const q = t ? "?target=" + encodeURIComponent(t) : ""
      const res = await fetch("/api/sarvam/run-rate" + q)
      if (!res.ok) throw new Error(res.statusText)
      const norm = normalizeRunRate(await res.json())
      if (!norm) throw new Error("run rate unreadable")
      setM(norm)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "run rate failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="rr">
      <div className="cheat-head">
        <TrendingUp aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Run rate</span>
        <span className="rr-input">
          <input aria-label="Target cards" value={target} onChange={(e) => setTarget(e.target.value)} inputMode="numeric" />
          <button onClick={() => load(target)} disabled={busy} className="chip" aria-label="Project run rate">
            {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Project
          </button>
        </span>
      </div>
      {err ? <p className="rr-err" aria-live="polite">{err}</p> : null}
      {!err && m ? (
        <div className="rr-body">
          <p className={"rr-verdict " + (m.verdict === "behind" ? "rr-behind" : "rr-ok")}>{m.verdict === "behind" ? "Behind pace" : "On track"}</p>
          <ul className="rr-rows">
            <li><span>Needed per day</span><b>{m.required_daily === null ? "exam day reached" : m.required_daily + " cards"}</b></li>
            <li><span>Last week pace</span><b>{m.current_daily + "/day"}</b></li>
            <li><span>Shortfall</span><b>{m.shortfall === 0 ? "none" : m.shortfall + " cards"}</b></li>
            <li><span>Exam in</span><b>{m.exam_days + " days"}</b></li>
          </ul>
          <p className="rr-sum">{m.cards_seen} cards seen · target {m.target_cards} · {m.note}</p>
        </div>
      ) : null}
    </div>
  )
}
