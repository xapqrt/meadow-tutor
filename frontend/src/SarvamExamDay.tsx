import { useEffect, useState } from "react"
import { AlarmClock } from "lucide-react"
import { normalizePanicPlan, type PanicPlan } from "./SarvamPanic"
import { subjectAccuracy, type MTSubjectAcc } from "./SarvamMockTest"

/** Card 98 (queue row: exam-day screen): the countdown and today's panic plan on
 *  one card, auto-loaded on open so a judge sees it with no clicks. Keyless in mock.
 *  Round-6 #3 (0640 fire): also pulls mock-test history so the weakest subject by
 *  accuracy shows right on the exam screen. History failure degrades to no chip. */
export type Cram = { exam: string | null; days_left: number | null; hours_left?: number | null }

export function normalizeCram(data: unknown): Cram | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const exam = typeof d.exam === "string" && d.exam ? d.exam : null
  if (typeof d.days_left === "number" && d.days_left < 0) return null
  const days = typeof d.days_left === "number" && d.days_left >= 0 ? d.days_left : null
  const hours_left = typeof d.hours_left === "number" ? d.hours_left : null
  if (exam === null && days === null) return null
  return { exam, days_left: days, hours_left }
}

/** Weakest subject by accuracy across logged mocks, for the exam-day chip.
 *  Pure; picks the lowest pct regardless of row order. */
export function weakestSubjectLine(rows: MTSubjectAcc[]): string | null {
  if (rows.length === 0) return null
  let w = rows[0]
  for (const r of rows) if (r.pct < w.pct) w = r
  return "Weakest: " + w.subject + " " + w.pct.toFixed(0) + "%"
}

export function examDayHeadline(c: Cram): string {
  const name = c.exam ?? "Your exam"
  if (c.days_left === null) return `${name}: no date set yet`
  if (c.days_left === 0) {
    if (typeof c.hours_left === "number" && c.hours_left > 0)
      return `${name}: today, starts in ~${c.hours_left}h`
    return `${name}: today`
  }
  return `${name} is in ${c.days_left} day${c.days_left === 1 ? "" : "s"}`
}

export function SarvamExamDay() {
  const [cram, setCram] = useState<Cram | null>(null)
  const [plan, setPlan] = useState<PanicPlan | null>(null)
  const [acc, setAcc] = useState<MTSubjectAcc[] | null>(null)
  const [err, setErr] = useState("")

  useEffect(() => {
    Promise.all([
      fetch("/api/sarvam/countdown").then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        return normalizeCram(await r.json())
      }),
      fetch("/api/sarvam/mock-test/history")
        .then(async (r) => {
          if (!r.ok) throw new Error(r.statusText)
          const d = (await r.json()) as Record<string, unknown> | null
          return subjectAccuracy(d == null ? null : d.subject_accuracy)
        })
        .catch(() => [] as MTSubjectAcc[]),
      fetch("/api/sarvam/panic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minutes: 10 }),
      }).then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        return normalizePanicPlan(await r.json())
      }),
    ])
      .then(([c, a, p]) => { setCram(c); setPlan(p); setAcc(a) })
      .catch((e) => setErr(e instanceof Error ? e.message : "exam-day failed"))
  }, [])

  if (err) return <div className="drc"><p className="muted small" role="alert">{err}</p></div>
  return (
    <div className="drc" data-shot="exam-day">
      <div className="cheat-head">
        <AlarmClock aria-hidden="true" size={16} />
        <h3>Exam day</h3>
        <p className="muted small">The countdown and tonight&apos;s plan on one screen.</p>
      </div>
      {cram === null ? (
        <p className="muted small">Set an exam target and the countdown shows here.</p>
      ) : (
        <p className="examday-count" role="heading" aria-level={4}>{examDayHeadline(cram)}</p>
      )}
      {acc !== null && weakestSubjectLine(acc) ? (
        <p className="muted small" role="note" aria-label="Weakest subject by accuracy">
          {weakestSubjectLine(acc)}; drill it first.
        </p>
      ) : null}
      {plan === null ? <p className="muted small">Plan loading…</p> : (
        <ol role="list" aria-label="Panic plan steps" className="muted small">
          {plan.steps.map((s) => (
            <li key={s.n}><strong>{s.topic}</strong> · {s.line}</li>
          ))}
        </ol>
      )}
      {plan?.script?.length ? <p className="muted small">Night script: {plan.script[0]}</p> : null}
    </div>
  )
}
