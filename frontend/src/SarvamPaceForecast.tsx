import { useEffect, useState } from "react"

type Row = { date: string; due: number; done: number; backlog: number }

type Pace = {
  days: number
  capacity: number
  capacityDefault: boolean
  backlogStart: number
  endBacklog: number
  catchUpDate: string | null
  projections: Row[]
}

function isFiniteInt(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && Number.isInteger(v)
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function normalizePaceForecast(data: unknown): Pace | null {
  if (typeof data !== "object" || data === null) return null
  const d = data as Record<string, unknown>
  if (!isFiniteInt(d.days) || d.days < 1) return null
  if (!isFiniteInt(d.capacity) || d.capacity < 1) return null
  if (typeof d.capacity_default !== "boolean") return null
  if (!isFiniteInt(d.backlog_start) || d.backlog_start < 0) return null
  if (!isFiniteInt(d.end_backlog) || d.end_backlog < 0) return null
  if (d.catch_up_date !== null && !(typeof d.catch_up_date === "string" && DATE_RE.test(d.catch_up_date))) return null
  if (!Array.isArray(d.projections) || d.projections.length !== d.days) return null
  const rows: Row[] = []
  for (const r of d.projections) {
    if (typeof r !== "object" || r === null) return null
    const row = r as Record<string, unknown>
    if (!(typeof row.date === "string" && DATE_RE.test(row.date))) return null
    if (!isFiniteInt(row.due) || row.due < 0) return null
    if (!isFiniteInt(row.done) || row.done < 0) return null
    if (!isFiniteInt(row.backlog) || row.backlog < 0) return null
    rows.push({ date: row.date, due: row.due, done: row.done, backlog: row.backlog })
  }
  return {
    days: d.days,
    capacity: d.capacity,
    capacityDefault: d.capacity_default,
    backlogStart: d.backlog_start,
    endBacklog: d.end_backlog,
    catchUpDate: d.catch_up_date,
    projections: rows,
  }
}

const SHOWN = 30

export function SarvamPaceForecast() {
  const [pace, setPace] = useState<Pace | null>(null)
  const [state, setState] = useState("loading")
  const [cap, setCap] = useState("")

  useEffect(() => {
    let alive = true
    fetch("/api/sarvam/paceforecast?days=30")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((body) => {
        if (!alive) return
        const p = normalizePaceForecast(body)
        if (!p) {
          setState("unreadable")
          return
        }
        setPace(p)
        setCap(String(p.capacity))
        setState("ready")
      })
      .catch(() => alive && setState("error"))
    return () => {
      alive = false
    }
  }, [])

  const refetch = (capacity: number) => {
    setState("loading")
    fetch(`/api/sarvam/paceforecast?days=30&capacity=${capacity}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((body) => {
        const p = normalizePaceForecast(body)
        if (!p) {
          setState("unreadable")
          return
        }
        setPace(p)
        setState("ready")
      })
      .catch(() => setState("error"))
  }

  const shown = pace ? pace.projections.slice(0, SHOWN) : []
  const maxBacklog = Math.max(1, ...shown.map((r) => r.backlog))

  return (
    <section className="sarl-card pfc-card" aria-label="Backlog pace forecast">
      <header className="pfc-head">
        <h3>Backlog pace</h3>
        <span className="pfc-cap">
          {pace ? `${pace.capacity} cards/day${pace.capacityDefault ? " (est.)" : ""}` : ""}
        </span>
      </header>
      {state === "loading" && <p className="pfc-line">Loading pace…</p>}
      {state === "error" && <p className="pfc-line">Pace forecast unavailable.</p>}
      {state === "unreadable" && <p className="pfc-line">Pace forecast unreadable.</p>}
      {state === "ready" && pace && (
        <div className="pfc-body">
          {pace.endBacklog === 0 && pace.backlogStart === 0 && (
            <p className="pfc-line">No backlog. Nothing due right now.</p>
          )}
          {pace.endBacklog === 0 && pace.backlogStart > 0 && (
            <p className="pfc-line">
              At {pace.capacity}/day the backlog clears by {pace.catchUpDate}.
            </p>
          )}
          {pace.endBacklog > 0 && (
            <p className="pfc-line">
              Backlog after {pace.days} days: {pace.endBacklog}
              {pace.catchUpDate ? `, clears by ${pace.catchUpDate}` : " (no clear in window)"}
            </p>
          )}
          <div className="pfc-bars" role="img" aria-label="Projected end-of-day backlog">
            {shown.map((r) => (
              <div
                key={r.date}
                className="pfc-day"
                style={{ height: `${Math.max(6, (r.backlog / maxBacklog) * 100)}%` }}
                title={`${r.date}: ${r.backlog} left, ${r.done} done of ${r.due} due`}
              >
                <span />
              </div>
            ))}
          </div>
          <div className="pfc-target">
            <label htmlFor="pfc-cap-input">Daily capacity</label>
            <input
              id="pfc-cap-input"
              className="pfc-input"
              value={cap}
              inputMode="numeric"
              onChange={(e) => setCap(e.target.value.replace(/[^0-9]/g, ""))}
            />
            <button
              type="button"
              className="pfc-set"
              onClick={() => {
                const n = parseInt(cap, 10)
                if (Number.isFinite(n) && n >= 1) refetch(Math.min(n, 500))
              }}
            >
              Set
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
