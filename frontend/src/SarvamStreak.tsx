import { useEffect, useState } from "react"
import { normalizeMockHistory } from "./SarvamMockTest"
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
  freezesLeft: number | null
  freezesEarned: number | null
  freezesUsed: number | null
  nextFreezeIn: number | null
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
  const freezesLeft = num(d.freezes_left)
  const freezesEarned = num(d.freezes_earned)
  const freezesUsed = num(d.freezes_used)
  const nextFreezeIn = num(d.next_freeze_in)
  return { current, best, activeDays, lastActive, todayActive: d.today_active === true, freezesLeft, freezesEarned, freezesUsed, nextFreezeIn }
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

/** Card 79 (queue row: streak garden bloom): the garden blooms when the last scored
 *  mock lands above the 70 percent bar, tying the mock loop to the streak visual.
 *  Pure so the fetch-optional path stays testable. */
export function lastScoredMock(tests: { score: number | null; max: number | null }[]): { score: number; max: number } | null {
  for (let i = tests.length - 1; i >= 0; i--) {
    const t = tests[i]
    if (t && t.score !== null && t.max !== null && t.max > 0) return { score: t.score, max: t.max }
  }
  return null
}

/** Streak-freeze forecast chip: names when the next 7-day streak freeze lands
 *  and how many are already in hand. Hidden on a dead streak and on an older
 *  backend that does not send the freeze fields. Pure, no fetch. */
export function streakFreezeLine(s: StudyStreak): string | null {
  if (s.current === 0 || s.nextFreezeIn === null) return null
  const days = s.nextFreezeIn === 1 ? '1 active day' : s.nextFreezeIn + ' active days'
  const left = s.freezesLeft ?? 0
  if (left > 0) return (left === 1 ? '1 freeze in hand, next in ' : left + ' freezes in hand, next in ') + days
  return 'Next freeze in ' + days
}

/** Card 94 (queue row 7: mercy math legible): the freeze ledger on one line -
 *  how many of the freezes the chain earned have actually bridged a missed day.
 *  Hidden on a dead streak and when the backend sends no earned count. Pure. */
export function freezeMercyLine(s: StudyStreak): string | null {
  const earned = s.freezesEarned
  if (earned === null || earned <= 0) return null
  const used = s.freezesUsed ?? 0
  const left = s.freezesLeft
  const base = used + ' used of ' + earned + ' earned'
  return left === null ? base : base + ', ' + left + ' left'
}

/** Card (1400 fire): when the current chain is frozen - a missed day was
 *  bridged by a freeze (freezes_used > 0) - the card names that instead of
 *  showing a bare "N days in a row". Count comes from the payload only; never
 *  a date (the backend does not name the bridged day). Hidden on a dead streak,
 *  zero used, or an older backend with no freeze fields. Pure. */
export function streakFrozenLine(s: StudyStreak): string | null {
  if (s.current === 0 || s.current === null) return null
  const used = s.freezesUsed
  if (used === null || used === undefined || used <= 0) return null
  return used === 1 ? "1 missed day bridged by a freeze" : used + " missed days bridged by freezes"
}

export function mockBloomPct(score: number, max: number): number | null {
  if (max <= 0) return null
  return Math.round((score / max) * 100)
}

export function bloomAria(pct: number | null): string | null {
  if (pct === null || pct <= 70) return null
  return "Garden in bloom, last mock scored " + pct + " percent"
}

/** 1030 fire (queue row 62): the streak grid names its own longest active
 *  run, computed from the grid cells themselves (the backend grid endpoint
 *  carries no streak fields - derived, never invented), alongside the
 *  current streak when the streak card loaded. Window-honest. Pure. */
export function longestRunFromCells(cells: { active: boolean }[]): number {
  let best = 0
  let run = 0
  for (const c of cells) {
    run = c.active ? run + 1 : 0
    if (run > best) best = run
  }
  return best
}

export function streakGridCap(activeCells: number, longestRun: number, current: number | null): string {
  let out = "Last 28 days: " + activeCells + " active"
  if (longestRun > 0) out += ", longest run " + longestRun + (longestRun === 1 ? " day" : " days")
  if (current !== null && current > 0) out += ", now " + current + " in a row"
  return out
}

export function SarvamStreak() {
  const [s, setS] = useState<StudyStreak | null>(null)
  const [g, setG] = useState<StreakGrid | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [lastMock, setLastMock] = useState<{ score: number; max: number } | null>(null)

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
      try {
        const mres = await fetch("/api/sarvam/mock-test/history")
        if (mres.ok) {
          const mh = normalizeMockHistory(await mres.json())
          setLastMock(mh ? lastScoredMock(mh.tests) : null)
        }
      } catch { /* bloom is best-effort: history unreadable leaves the garden as-is */ }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "streak failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const bloomPct = lastMock ? mockBloomPct(lastMock.score, lastMock.max) : null
  const bloomAriaStr = bloomAria(bloomPct)
  const freezeLine = s ? streakFreezeLine(s) : null
  const mercyLine = s ? freezeMercyLine(s) : null
  const frozenLine = s ? streakFrozenLine(s) : null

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
            {freezeLine ? <div className='streakcard-row'><span>freeze forecast</span><span>{freezeLine}</span></div> : null}
            {mercyLine ? <div className='streakcard-row'><span>mercy math</span><span>{mercyLine}</span></div> : null}
            {frozenLine ? <div className='streakcard-row'><span>streak state</span><span>{frozenLine}</span></div> : null}
          </div>
        ) : (
          <p className="streakcard-note">No graded reviews yet. Grade a card in Review due and the streak starts.</p>
        )
      ) : null}
      {g ? (
        <>
        <p className="muted small streakgrid-cap">{streakGridCap(g.activeCells, longestRunFromCells(g.cells), s ? s.current : null)}</p>
        <div className="streakgrid" role="img" aria-label={streakGridCap(g.activeCells, longestRunFromCells(g.cells), s ? s.current : null)}>
          {g.cells.map((c) => (
            <span key={c.date} title={c.active ? c.date + ": " + c.count + (c.count === 1 ? " review" : " reviews") : c.date} className={"streakgrid-cell" + (c.active ? " active" : "")} />
          ))}
        </div>
        </>
      ) : null}
      {bloomAriaStr && lastMock ? (
        <p className="streak-bloom" role="status" aria-label={bloomAriaStr}>
          <span aria-hidden="true" className="streak-bloom-flower">✿</span> Garden in bloom: last mock {lastMock.score}/{lastMock.max} ({bloomPct}%)
        </p>
      ) : null}
    </div>
  )
}
