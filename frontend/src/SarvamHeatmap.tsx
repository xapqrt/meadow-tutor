import { useEffect, useState } from "react"
import { Flame, Loader2 } from "lucide-react"

/** Mistake heatmap card: topic risk from the mistake diary + overdue cards,
 *  worst first, so revision goes where it hurts. Keyless (local store). */
export type HeatRow = { topic: string; risk: number }

export function normalizeHeatmap(data: unknown): HeatRow[] {
  if (!data || typeof data !== "object") return []
  const rows: HeatRow[] = []
  for (const [topic, risk] of Object.entries(data as Record<string, unknown>)) {
    if (typeof risk === "number" && risk > 0) rows.push({ topic, risk })
  }
  return rows.sort((a, b) => b.risk - a.risk)
}

export type HeatBucket = "hot" | "warm" | "cool"

/** Severity band for a risk value against the top risk: hot >= 2/3, warm >= 1/3, else cool. */
export function heatBucket(risk: number, max: number): HeatBucket {
  if (!(max > 0) || !Number.isFinite(risk) || risk <= 0) return "cool"
  const f = risk / max
  if (f >= 2 / 3) return "hot"
  if (f >= 1 / 3) return "warm"
  return "cool"
}

/** Card (0545 fire: row tooltip): each row's tooltip names its share of the
 *  tracked risk total. Pure. */
export function heatRowTip(risk: number, total: number): string {
  const pct = total > 0 ? Math.round((risk / total) * 100) : 0
  return `${risk} pts, ${pct}% of tracked risk`
}

/** Card (0430 fire: weakest chip): the weakest row's chip is visible to sighted
 *  readers too; the aria-label already names it. Pure. */
export function heatWeakestChip(isWeakest: boolean): string | null {
  return isWeakest ? "Weakest" : null
}

/** aria-label for a heatmap row (0615): the weakest row names its score for
 *  screen readers; other rows stay unlabeled (their text is already readable). Pure. */
export function heatRowLabel(topic: string, risk: number, isWeakest: boolean): string | undefined {
  return isWeakest ? `Weakest topic ${topic}, risk score ${risk}` : undefined
}

export function SarvamHeatmap() {
  const [rows, setRows] = useState<HeatRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  function load() {
    setBusy(true); setErr("")
    fetch("/api/sarvam/heatmap")
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const n = normalizeHeatmap(await r.json())
        setRows(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "heatmap failed"))
      .finally(() => setBusy(false))
  }

  useEffect(load, [])

  const max = rows && rows.length ? rows[0].risk : 1
  const total = rows ? rows.reduce((a, r) => a + r.risk, 0) : 0
  return (
    <div className="heatmap">
      <div className="cheat-head">
        <Flame aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Mistake heatmap</span>
        <button onClick={load} disabled={busy} className="chip action" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {rows !== null && rows.length === 0 ? (
        <p className="muted small">No mistakes logged yet. Wrong answers and overdue cards light this up.</p>
      ) : null}
      {rows && rows.length ? (
        <div className="heat-rows">
          {rows.map((r, i) => (
            <div key={r.topic} className="heat-row" title={heatRowTip(r.risk, total)} aria-label={heatRowLabel(r.topic, r.risk, i === 0)}>
              <span className="heat-topic">{r.topic}</span>
              {heatWeakestChip(i === 0) ? <span className="chip heat-weakest">{heatWeakestChip(i === 0)}</span> : null}
              <span className="heat-bar">
                <span className={`heat-fill heat-${heatBucket(r.risk, max)}`} style={{ width: `${Math.max(8, Math.round((r.risk / max) * 100))}%` }} />
              </span>
              <span className="cheat-risk">{r.risk}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
