import { useEffect, useState } from "react"
import { ClipboardList, Loader2 } from "lucide-react"
import { normalizeHeatmap, type HeatRow } from "./SarvamHeatmap"

/** Session composer: turns tonight's mistake heatmap into an ordered, time-budgeted
 *  plan. Due reviews come first (from /api/plan, the same source the desk planner
 *  uses), then weakest topic first with each topic rotating recall -> practice ->
 *  teach-back, and leftover minutes fold into the top topic with the plan reporting where they went. Pure frontend, keyless. */

export type ComposerStep = { topic: string; kind: "recall" | "practice" | "teach" | "review"; minutes: number }
export type ComposerPlan = { minutes: number; steps: ComposerStep[]; spare: number; folded?: number; folded_topic?: string }
export type PlanStep = { kind: string; minutes: number; text?: string; ask?: string; doc_id?: number }

/** Folds /api/plan's due-review step in front of the heatmap rotation, so a session
 *  never starts on new material while FSRS cards are slipping. */
/** 1045 fire (queue row 52): composer length preset chips. Verified first:
 *  the composer already renders chips at 20/40/60, so this card's 10/20/30
 *  ships as 10 and 30 ADDED, never replacing the existing presets. Pure
 *  constant so the chip row and its tests read from one source. */
export const COMPOSER_PRESETS = [10, 20, 30, 40, 60]

export function composeSession(rows: HeatRow[], minutes: number, reviewMinutes = 0): ComposerPlan {
  const total = Math.max(10, Math.min(180, Math.round(minutes)))
  const sorted = [...rows].sort((a, b) => b.risk - a.risk)
  const steps: ComposerStep[] = []
  const review = Math.max(0, Math.round(reviewMinutes))
  if (review && total >= 4) {
    const rv = Math.min(review, Math.floor(total * 0.3))
    steps.push({ topic: "due reviews", kind: "review", minutes: rv })
    if (!sorted.length) return { minutes: total, steps, spare: total - rv }
  } else if (!sorted.length) {
    return { minutes: total, steps: [], spare: total }
  }
  let used = steps.reduce((a, s) => a + s.minutes, 0)
  for (const row of sorted) {
    if (total - used < 4) break
    const b = Math.min(Math.max(4, Math.floor((total - used) / sorted.length)), total - used)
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
  if (spare > 0 && steps.length) {
    const top = steps.find((s) => s.kind !== "review") ?? steps[0]
    top.minutes += spare
    return { minutes: total, steps, spare: 0, folded: spare, folded_topic: top.topic }
  }
  return { minutes: total, steps, spare: 0 }
}

/** Card (1930 fire): the composer names the total it is composing when the
 *  plan lands - one summary line with the minutes and the step count, so the
 *  total no longer shows only in the folded-spare case. Pure. */
export function composerSummaryLine(plan: { minutes: number; steps: { minutes: number }[] } | null): string | null {
  if (!plan || !plan.steps.length) return null
  return `Plan: ${plan.minutes} min across ${plan.steps.length} steps`
}

/** Returns the minutes /api/plan budgeted for due reviews, or 0 when none are due. */
export function planReviewMinutes(planSteps: PlanStep[]): number {
  const s = planSteps.find((p) => p.kind === "review")
  return s ? Math.max(0, Math.round(s.minutes)) : 0
}

/** Days-left wording for the cram strip (0645): 0 means the exam is today,
 *  1 is singular, anything else plural. Pure. */
export function cramDaysPhrase(days: number): string {
  if (days <= 0) return "today"
  return `in ${days} day${days === 1 ? "" : "s"}`
}

export function SarvamSessionComposer() {
  const [, setRows] = useState<HeatRow[] | null>(null)
  const [plan, setPlan] = useState<ComposerPlan | null>(null)
  const [mins, setMins] = useState(40)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [cram, setCram] = useState<{ exam: string | null; days_left: number | null } | null>(null)

  function compose(m: number) {
    setMins(m)
    setErr("")
    setBusy(true)
    Promise.all([
      fetch("/api/sarvam/heatmap").then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        return normalizeHeatmap(await r.json())
      }),
      fetch(`/api/plan?minutes=${m}`).then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const p = await r.json()
        return planReviewMinutes(p.steps ?? [])
      }),
      fetch("/api/sarvam/countdown").then(async (r) => {
        if (!r.ok) return null
        const j = await r.json()
        return { exam: j.exam ?? null, days_left: j.days_left ?? null }
      }).catch(() => null),
    ])
      .then(([heat, reviewMins, cramInfo]) => {
        setRows(heat)
        setCram(cramInfo)
        setPlan(composeSession(heat, m, reviewMins))
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "composer failed"))
      .finally(() => setBusy(false))
  }

  useEffect(() => { compose(40) }, [])

  return (
    <div className="scomposer">
      <div className="cheat-head">
        <ClipboardList aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Session composer</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {COMPOSER_PRESETS.map((m) => (
            <button key={m} disabled={busy} className={`chip action ${mins === m ? "primary" : ""}`} onClick={() => compose(m)}
              >{m} min</button>
          ))}
        </span>
      </div>
      {cram && typeof cram.days_left === "number" && cram.days_left >= 0 && cram.days_left < 7 ? (
        <div className="cramstrip">
          <strong>Cram mode</strong>
          <p className="muted small">{cram.exam ?? "Your exam"} is {cramDaysPhrase(cram.days_left)}: due reviews lead, then recall on your weakest topics first.</p>
        </div>
      ) : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {busy && !plan ? <p className="muted small" aria-live="polite"><Loader2 aria-hidden="true" className="spin" size={14} /> Composing…</p> : null}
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
          <p className="muted small composer-summary" aria-label={composerSummaryLine(plan) || ""}>{composerSummaryLine(plan)}</p>
          {plan.spare > 0 ? (
            <p className="muted small">{plan.spare} min spare: only reviews are due right now, so the rest of the slot stays open until mistakes are logged.</p>
          ) : null}
          {typeof plan.folded === "number" && plan.folded > 0 && plan.folded_topic ? (
            <p className="muted small">
              {plan.minutes} min total: {plan.folded} min spare folded into {plan.folded_topic}, the weakest topic gets the extra time.
            </p>
          ) : null}
          <p className="muted small">Review minutes come from the desk planner: they land first so due cards never wait behind new material.</p>
        </>
      ) : null}
    </div>
  )
}
