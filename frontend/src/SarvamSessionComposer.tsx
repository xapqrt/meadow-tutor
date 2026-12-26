import { useEffect, useState } from "react"
import { ClipboardList, Loader2 } from "lucide-react"
import { normalizeHeatmap, type HeatRow } from "./SarvamHeatmap"

/** Session composer: turns tonight's mistake heatmap into an ordered, time-budgeted
 *  plan. Weakest topic first, each topic rotates recall -> practice -> teach-back,
 *  and leftover minutes go to the top topic. Pure frontend, keyless. */

export type ComposerStep = { topic: string; kind: "recall" | "practice" | "teach"; minutes: number }
export type ComposerPlan = { minutes: number; steps: ComposerStep[]; spare: number }

export function composeSession(rows: HeatRow[], minutes: number): ComposerPlan {
  const total = Math.max(10, Math.min(180, Math.round(minutes)))
  const sorted = [...rows].sort((a, b) => b.risk - a.risk)
  if (!sorted.length) return { minutes: total, steps: [], spare: total }
  const steps: ComposerStep[] = []
  let used = 0
  for (const row of sorted) {
    if (total - used < 4) break
    const b = Math.min(Math.max(4, Math.floor(total / sorted.length)), total - used)
    const recall = Math.max(2, Math.round(b * 0.4))
    let practice = Math.max(2, Math.round(b * 0.35))
    let teach = b - recall - practice
    if (teach < 2) {
      practice += teach
      teach = 0
    }
    steps.push({ topic: row.topic, kind: "recall", minutes: recall })
    steps.push({ topic: row.topic, kind: "practice", minutes: practice })
    if (teach) steps.push({ topic: row.topic, kind: "teach", minutes: teach })
    used += recall + practice + teach
  }
  const spare = total - used
  if (spare > 0 && steps.length) steps[0].minutes += spare
  return { minutes: total, steps, spare: Math.max(0, spare - (steps.length ? spare : 0)) || 0 }
}

export function SarvamSessionComposer() {
  const [, setRows] = useState<HeatRow[] | null>(null)
  const [plan, setPlan] = useState<ComposerPlan | null>(null)
  const [mins, setMins] = useState(40)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  function compose(m: number) {
    setMins(m)
    setErr("")
    setBusy(true)
    fetch("/api/sarvam/heatmap")
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const heat = normalizeHeatmap(await r.json())
        setRows(heat)
        setPlan(composeSession(heat, m))
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "composer failed"))
      .finally(() => setBusy(false))
  }

  useEffect(() => { compose(40) }, [])

  return (
    <div className="composer">
      <div className="cheat-head">
        <ClipboardList size={16} />
        <span className="cheat-sec-title">Session composer</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {[20, 40, 60].map((m) => (
            <button key={m} disabled={busy} className={`chip action ${mins === m ? "primary" : ""}`} onClick={() => compose(m)}>{m} min</button>
          ))}
        </span>
      </div>
      {err ? <p className="recall-err">{err}</p> : null}
      {busy && !plan ? <p className="muted small"><Loader2 className="spin" size={14} /> Composing…</p> : null}
      {plan && !plan.steps.length ? (
        <p className="muted small">No mistakes logged yet. Log a few wrong answers and the composer builds a plan around them.</p>
      ) : null}
      {plan && plan.steps.length ? (
        <>
          <div className="composer-steps">
            {plan.steps.map((s, i) => (
              <div key={`${s.topic}-${s.kind}-${i}`} className="composer-step">
                <span className={`composer-badge c-${s.kind}`}>{s.kind}</span>
                <span className="composer-topic">{s.topic}</span>
                <span className="composer-mins">{s.minutes} min</span>
              </div>
            ))}
          </div>
          {plan.spare > 0 ? <p className="muted small">{plan.spare} min spare: ask your teacher anything, or take a break.</p> : null}
        </>
      ) : null}
    </div>
  )
}
