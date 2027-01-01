import { useEffect, useState } from "react"
import { ListChecks, Loader2, RefreshCw } from "lucide-react"

/** Study plan card: cards due each of the next 7 days plus the suggested
 *  catch-up share of the run-rate shortfall. Keyless store math. */
export type StudyPlan = {
  days: string[]
  due: number[]
  catchup: number[]
  total: number[]
  required_daily: number | null
  current_daily: number
  verdict: "on track" | "behind"
  shortfall: number
  note: string
}

export function normalizeStudyPlan(data: unknown): StudyPlan | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.days) || !Array.isArray(d.due) || !Array.isArray(d.catchup)) return null
  if (d.days.length !== 7 || d.due.length !== 7 || d.catchup.length !== 7) return null
  if (!d.days.every((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x))) return null
  const nums = (a: unknown[]) =>
    a.map((v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : -1))
  const due = nums(d.due)
  const catchup = nums(d.catchup)
  if (due.some((v) => v < 0) || catchup.some((v) => v < 0)) return null
  const rd = d.required_daily
  if (rd !== null && (typeof rd !== "number" || !Number.isFinite(rd) || rd < 0)) return null
  if (d.verdict !== "on track" && d.verdict !== "behind") return null
  if (typeof d.shortfall !== "number" || !Number.isFinite(d.shortfall) || d.shortfall < 0) return null
  if (typeof d.current_daily !== "number" || !Number.isFinite(d.current_daily) || d.current_daily < 0) return null
  if (typeof d.note !== "string") return null
  return {
    days: d.days as string[],
    due,
    catchup,
    total: due.map((v, i) => v + catchup[i]),
    required_daily: rd === null ? null : Math.round(rd * 10) / 10,
    current_daily: Math.round(d.current_daily * 10) / 10,
    verdict: d.verdict,
    shortfall: Math.round(d.shortfall),
    note: d.note,
  }
}

const WDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** Card (0400 fire: day tooltip): each plan-day row's tooltip splits the day
 *  total into its parts; the catch-up clause drops when there is none. Pure. */
export function planDayTip(due: number, catchup: number, total: number): string {
  return catchup > 0
    ? `Due ${due} + catch-up ${catchup} = ${total} cards`
    : `Due ${due} = ${total} cards`
}

/** Card (0145 fire): the heaviest day of the week by total load, derived
 *  from the plan payload totals only; tie keeps the first (earliest) day.
 *  Null-safe before the plan loads. Pure. */
export function planHeaviestDay(pl: StudyPlan | null): { label: string; total: number } | null {
  if (!pl || pl.days.length === 0 || pl.total.length !== pl.days.length) return null
  let best = 0
  for (let i = 1; i < pl.days.length; i++) {
    if (pl.total[i] > pl.total[best]) best = i
  }
  const dt = new Date(pl.days[best] + "T00:00:00")
  return { label: WDAY[dt.getDay()] + " " + pl.days[best].slice(5), total: pl.total[best] }
}

/** Card (1000 fire: ahead verdict names the best day): when the plan is on
 *  track and strictly ahead of the required pace, the verdict line shows both
 *  pace numbers and names the lightest day of the week (the day with the most
 *  slack); tie keeps the first (earliest) day. Null when behind, on pace, or
 *  the target is unknown, so the bare line keeps its old shape. Pure. */
export function planLightestDay(pl: StudyPlan | null): { label: string; total: number } | null {
  if (!pl || pl.days.length === 0 || pl.total.length !== pl.days.length) return null
  let best = 0
  for (let i = 1; i < pl.days.length; i++) {
    if (pl.total[i] < pl.total[best]) best = i
  }
  const dt = new Date(pl.days[best] + "T00:00:00")
  return { label: WDAY[dt.getDay()] + " " + pl.days[best].slice(5), total: pl.total[best] }
}

export function planAheadLine(pl: StudyPlan | null): string | null {
  if (!pl || pl.verdict !== "on track" || pl.required_daily === null) return null
  if (!(pl.current_daily > pl.required_daily)) return null
  const base = `Pace ${pl.current_daily}/day vs required ${pl.required_daily}/day, ahead`
  const lightest = planLightestDay(pl)
  return lightest
    ? `${base} · lightest day: ${lightest.label}, ${lightest.total} cards`
    : base
}

/** Card (1015 fire: behind verdict names the worst day): when the plan is
 *  behind and the target is known, the verdict line keeps the pace numbers
 *  and shortfall and names the heaviest day with its load against the daily
 *  target, so the worst day is a fact beside the pace, not buried in rows.
 *  Null when the target is unknown (exam-day-reached case keeps the old
 *  bare render). Pure. */
export function planBehindLine(pl: StudyPlan | null): string | null {
  if (!pl || pl.verdict !== "behind" || pl.required_daily === null) return null
  const base = `Pace ${pl.current_daily}/day vs required ${pl.required_daily}/day, ${pl.shortfall} cards short`
  const heaviest = planHeaviestDay(pl)
  return heaviest
    ? `${base} - worst day: ${heaviest.label}, ${heaviest.total} cards vs ${pl.required_daily}/day target`
    : base
}

export function SarvamPlan() {
  const [p, setP] = useState<StudyPlan | null>(null)
  const heaviest = planHeaviestDay(p)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/plan")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeStudyPlan(await res.json())
      if (!n) throw new Error("plan unreadable")
      setP(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "plan failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="plan">
      <div className="cheat-head">
        <ListChecks aria-hidden="true" size={16} />
        <span className="cheat-sec-title">7-day plan</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh 7-day plan" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {p ? (
        <div className="plan-body">
          <p className="plan-verdict" aria-live="polite">
            {p.verdict === "behind"
              ? planBehindLine(p) || `Pace ${p.current_daily}/day vs required ${p.required_daily}/day, ${p.shortfall} cards short`
              : planAheadLine(p) || "Pace meets the target"}
          </p>
          <ul className="plan-rows">
            {p.days.map((day, i) => {
              const dt = new Date(day + "T00:00:00")
              return (
                <li key={day} className="plan-day" title={planDayTip(p.due[i], p.catchup[i], p.total[i])}>
                  <span className="plan-day-date">{WDAY[dt.getDay()]} {day.slice(5)}</span>
                  <span className="plan-day-due">{p.due[i]} due</span>
                  {p.catchup[i] > 0 ? <span className="plan-catchup">+{p.catchup[i]} catch-up</span> : null}
                  <span className="plan-day-total">{p.total[i]}</span>
                </li>
              )
            })}
          </ul>
          {heaviest ? (
            <p className="plan-heavy" aria-label="Heaviest day of the week by total load">Heaviest day: {heaviest.label}, {heaviest.total} cards</p>
          ) : null}
          <p className="plan-note">{p.note}</p>
        </div>
      ) : !err ? (
        <p className="recall-err" aria-live="polite">Loading plan...</p>
      ) : null}
    </div>
  )
}
