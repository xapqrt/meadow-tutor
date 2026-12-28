import { useEffect, useState } from "react"
import { Flame, Loader2, RefreshCw } from "lucide-react"

/** Study streak card: how many days in a row the deck has been worked,
 *  straight from the SRS review history, plus a 28-day activity grid.
 *  Keyless. */
export type StudyStreak = {
  current: number
  best: number
  activeDays: number
  lastActive: string | null
  todayActive: boolean
}

export type StreakGrid = {
  days: number
  activeCells: number
  cells: { date: string; active: boolean; count: number }[]
}

export function normalizeStreak(data: unknown): StudyStreak | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)
  const current = num(d.current)
  const best = num(d.best)
  const activeDays = num(d.active_days)
  if (current === null || best === null || activeDays === null) return null
  const lastActive = typeof d.last_active === "string" && d.last_active ? d.last_active : null
  return { current, best, activeDays, lastActive, todayActive: d.today_active === true }
}

export function normalizeStreakGrid(data: unknown): StreakGrid | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const days = typeof d.days === "number" && Number.isFinite(d.days) && d.days > 0 ? d.days : null
  const activeCells = typeof d.active_cells === "number" && Number.isFinite(d.active_cells) && d.active_cells >= 0 ? d.active_cells : null
  if (days === null || activeCells === null || !Array.isArray(d.cells)) return null
  if (d.cells.length !== days) return null
  const cells: { date: string; active: boolean; count: number }[] = []
  for (const c of d.cells) {
    if (!c || typeof c !== "object") return null
    const cell = c as Record<string, unknown>
    if (typeof cell.date !== "string" || !cell.date) return null
    if (typeof cell.active !== "boolean") return null
    const count = typeof cell.count === "number" && Number.isFinite(cell.count) && cell.count >= 0 ? cell.count : 0
    cells.push({ date: cell.date, active: cell.active === true, count })
  }
  return { days, activeCells, cells }
}

export function SarvamStreak() {
  const [s, setS] = useState<StudyStreak | null>(null)
  const [g, setG] = useState<StreakGrid | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/streak")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeStreak(await res.json())
      if (!n) throw new Error("streak unreadable")
      setS(n)
      const gres = await fetch("/api/sarvam/streak_grid")
      if (gres.ok) setG(normalizeStreakGrid(await gres.json()))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "streak failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="streakcard">
      <div className="cheat-head">
        <Flame aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Study streak</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh study streak" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {s ? (
        s.current > 0 || s.activeDays > 0 ? (
          <div className="streakcard-rows">
            <div className="streakcard-row"><strong>{s.current} day{s.current === 1 ? "" : "s"} in a row</strong><span>{s.todayActive ? "studied today" : "today not yet"}</span></div>
            <div className="streakcard-row"><span>best run {s.best} day{s.best === 1 ? "" : "s"}</span><span>{s.activeDays} active day{s.activeDays === 1 ? "" : "s"} total</span></div>
            {s.lastActive ? <div className="streakcard-row"><span>last graded</span><span>{s.lastActive}</span></div> : null}
          </div>
        ) : (
          <p className="streakcard-note">No graded reviews yet. Grade a card in Review due and the streak starts.</p>
        )
      ) : null}
      {g ? (
        <div className="streakgrid" role="img" aria-label={"last 28 days, " + g.activeCells + " active"}>
          {g.cells.map((c) => (
            <span key={c.date} title={c.active ? c.date + ": " + c.count + (c.count === 1 ? " review" : " reviews") : c.date} className={"streakgrid-cell" + (c.active ? " active" : "")} />
          ))}
        </div>
      ) : null}
    </div>
  )
}
