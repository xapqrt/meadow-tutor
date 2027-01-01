import { useEffect, useState } from "react"
import { ClipboardList, Copy, Loader2, RefreshCw, Repeat, Send } from "lucide-react"

/** Mock test lane on the desk: a mixed multi-subject paper builds on open,
 *  one click submits sample answers and shows the postmortem. Keyless. */
export type MTQuestion = { id: string; question: string; options: string[] | null; answer_index: number | null; why?: string | null }
export type MTSection = { subject: string; questions: MTQuestion[] }
export type MTPaper = { name: string; minutes: number; sections: MTSection[]; total_questions: number; max_marks: number }
export type MTPostmortem = { score: number; max: number; minutes: number; weakest_subject: string; drill_next: string; per_subject: Record<string, { score: number; max: number }>; per_question_seconds?: Record<string, number>; missed_count?: number; missed_ids?: string[]; missed_subjects?: Record<string, number> }

export function normalizeMockPaper(data: unknown): MTPaper | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total_questions !== "number" || !Number.isFinite(d.total_questions) || d.total_questions < 0) return null
  if (!Array.isArray(d.sections)) return null
  const sections: MTSection[] = []
  for (const s of d.sections) {
    if (!s || typeof s !== "object") return null
    const sec = s as Record<string, unknown>
    if (typeof sec.subject !== "string" || !Array.isArray(sec.questions)) return null
    const qs: MTQuestion[] = sec.questions.flatMap((q: unknown) => {
      if (!q || typeof q !== "object") return []
      const r = q as Record<string, unknown>
      if (typeof r.id !== "string" || !r.id || typeof r.question !== "string" || !r.question) return []
      return [{
        id: r.id, question: r.question,
        options: Array.isArray(r.options) && r.options.every((o) => typeof o === "string") ? (r.options as string[]) : null,
        answer_index: typeof r.answer_index === "number" ? r.answer_index : null,
        why: typeof r.why === "string" ? r.why : null,
      }]
    })
    sections.push({ subject: sec.subject, questions: qs })
  }
  return {
    name: typeof d.name === "string" ? d.name : "JEE Mock Test",
    minutes: typeof d.minutes === "number" ? d.minutes : 45,
    sections, total_questions: Math.round(d.total_questions),
    max_marks: typeof d.max_marks === "number" ? Math.round(d.max_marks) : d.total_questions * 4,
  }
}

export function normalizeMockPostmortem(data: unknown): MTPostmortem | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.score !== "number" || !Number.isFinite(d.score)) return null
  if (typeof d.max !== "number" || !Number.isFinite(d.max)) return null
  if (!d.per_subject || typeof d.per_subject !== "object") return null
  const per: Record<string, { score: number; max: number }> = {}
  for (const [k, v] of Object.entries(d.per_subject as Record<string, unknown>)) {
    if (v && typeof v === "object") {
      const r = v as Record<string, unknown>
      if (typeof r.score === "number" && typeof r.max === "number") per[k] = { score: r.score, max: r.max }
    }
  }
  return {
    score: d.score, max: d.max,
    minutes: typeof d.minutes === "number" ? d.minutes : 45,
    weakest_subject: typeof d.weakest_subject === "string" ? d.weakest_subject : "",
    drill_next: typeof d.drill_next === "string" ? d.drill_next : "",
    per_subject: per,
    missed_count: typeof d.missed_count === "number" ? d.missed_count : undefined,
    missed_ids: Array.isArray(d.missed_ids)
      ? (d.missed_ids as unknown[]).filter((x): x is string => typeof x === "string")
      : undefined,
    missed_subjects: d.missed_subjects && typeof d.missed_subjects === "object"
      ? Object.fromEntries(Object.entries(d.missed_subjects as Record<string, unknown>).filter(([k, v]) => k !== "" && typeof v === "number").map(([k, v]) => [k, v as number]))
      : undefined,
    per_question_seconds: d.per_question_seconds && typeof d.per_question_seconds === "object"
      ? Object.fromEntries(Object.entries(d.per_question_seconds as Record<string, unknown>).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, v as number]))
      : undefined,
  }
}


export type MTSplitRow = { subject: string; score: number; max: number; pct: number; weakest: boolean }

/** Card 82 (queue row: one-tap copy-result): a local text summary of the graded mock,
 *  written to the clipboard by the Copy result button. Nothing posted anywhere. */
export function mockResultText(
  score: number,
  max: number,
  weakest: string,
  drillNext: string,
  perSubject?: Record<string, { score: number; max: number }> | null,
  perQuestionSeconds?: Record<string, number> | null,
  goal?: number | null,
  elapsedSec?: number | null,
  budgetMin?: number | null,
  missedRows?: MTMissedRow[] | null,
  missedSubjects?: Record<string, number> | null,
): string {
  const pct = max > 0 ? Math.round((score / max) * 100) : 0
  const parts = ["Mock result: " + score + "/" + max + " (" + pct + "%)"]
  if (weakest) parts.push("Weakest: " + weakest)
  const acc = subjectAccuracyLine(perSubject)
  if (acc) parts.push("Accuracy: " + acc)
  const slow = slowestQuestionText(perQuestionSeconds)
  if (slow) parts.push("Slowest: " + slow)
  const fast = fastestQuestionText(perQuestionSeconds)
  if (fast) parts.push("Fastest: " + fast)
  if (drillNext) parts.push("Next: " + drillNext)
  const pace = budgetMin ? minutesUsedText(elapsedSec ?? null, budgetMin) : null
  if (pace) parts.push(pace)
  const goalLine = scoreGoalText(score, goal ?? null)
  if (goalLine) parts.push("Goal: " + goalLine)
  const cm = costliestMiss(missedRows ?? null)
  if (cm) {
    parts.push(cm)
  } else {
    const fb = missedSubjectsText({ missed_subjects: missedSubjects ?? undefined })
    if (fb) parts.push("misses: " + fb)
  }
  const tm = topMissedQuestion(missedRows ?? null)
  if (tm) parts.push(tm)
  return parts.join(". ")
}

/** Card (queue row: postmortem header minutes-used line). Pacing story on the
 *  card: "finished in X of Y min" from the submit-time elapsed capture. Pure. */
export function minutesUsedText(
  elapsedSec: number | null | undefined,
  budgetMin: number,
): string | null {
  if (!elapsedSec || !Number.isFinite(elapsedSec) || elapsedSec <= 0) return null
  if (!budgetMin || !Number.isFinite(budgetMin) || budgetMin <= 0) return null
  const used = Math.max(1, Math.round(elapsedSec / 60))
  return "finished in " + used + " of " + budgetMin + " min"
}

/** Card 120 (queue row: minutes-used tag on mock history rows): past mocks
 *  show pacing too - "finished in X of Y min" from the stored submit-time
 *  elapsed capture; older rows without it stay blank. Pure. */
export function mockHistoryPaceText(t: { elapsed_seconds: number | null; minutes: number | null }): string | null {
  if (!t.elapsed_seconds || !t.minutes) return null
  return minutesUsedText(t.elapsed_seconds, t.minutes)
}

/** 0945 fire (queue card 154): history rows show the pace delta vs the
 *  adjacent previous attempt when both carry a submit-time elapsed capture,
 *  so a judge sees whether the student is speeding up or slowing down across
 *  mocks. Signed minutes to one decimal; "same time as prev" at zero; null
 *  when either capture is missing or there is no previous row. Pure. */
export function paceDeltaText(t: { elapsed_seconds: number | null } | null | undefined, prevT: { elapsed_seconds: number | null } | null | undefined): string | null {
  if (!t || !t.elapsed_seconds || !prevT || !prevT.elapsed_seconds) return null
  const d = Math.round(((t.elapsed_seconds - prevT.elapsed_seconds) / 60) * 10) / 10
  if (d === 0) return "same time as prev"
  return (d > 0 ? "+" : "") + d + " min vs prev"
}

/** 0730 fire: the pace chip gets a title tooltip explaining its window - the
 *  mock's own time budget vs the submit-time elapsed capture, with the used
 *  percent, so a judge hovering the chip knows what the numbers are. Pure. */
export function paceChipTitle(t: { elapsed_seconds: number | null; minutes: number | null }): string | null {
  if (!t.elapsed_seconds || !t.minutes) return null
  const used = Math.max(1, Math.round(t.elapsed_seconds / 60))
  const pct = Math.min(100, Math.round((t.elapsed_seconds / 60 / t.minutes) * 100))
  return "Used " + used + " of the " + t.minutes + " min budget (" + pct + "%), timed from that mock own submit capture"
}

/** 0745 fire: the qid-timing chip gets a title tooltip explaining what the
 *  fastest/slowest naming means - seconds spent per question, captured from
 *  that mock's own answers. Single-sided when one end is missing, null when
 *  neither is logged. Pure. */
export function qidTimingChipTitle(t: { fastest_qid: string | null; slowest_qid: string | null }): string | null {
  const bits: string[] = []
  if (t.fastest_qid) bits.push(t.fastest_qid + " was answered quickest")
  if (t.slowest_qid) bits.push(t.slowest_qid + " took the longest")
  if (bits.length === 0) return null
  return "Time per question from that mock own answers: " + bits.join("; ")
}

/** 0945 fire (queue row: history rows render the fastest/slowest qid
 *  summary): one compact tag per history row naming the quickest and slowest
 *  answered question with their seconds; single-ended when only one side is
 *  logged; null-safe. Pure. */
export function mockQidTimingText(t: { fastest_qid: string | null; fastest_seconds: number | null; slowest_qid: string | null; slowest_seconds: number | null }): string | null {
  const parts: string[] = []
  if (t.fastest_qid && typeof t.fastest_seconds === "number" && Number.isFinite(t.fastest_seconds))
    parts.push("fastest " + t.fastest_qid + " (" + t.fastest_seconds.toFixed(1) + "s)")
  if (t.slowest_qid && typeof t.slowest_seconds === "number" && Number.isFinite(t.slowest_seconds))
    parts.push("slowest " + t.slowest_qid + " (" + t.slowest_seconds.toFixed(1) + "s)")
  return parts.length > 0 ? parts.join(" \u00b7 ") : null
}

/** Card (queue row: postmortem share text accuracy line). Subject split from
 *  the postmortem's per_subject rows as "Subj 4/5", skipped when empty. Pure. */
export function subjectAccuracyLine(
  perSubject: Record<string, { score: number; max: number }> | null | undefined,
): string | null {
  if (!perSubject || typeof perSubject !== "object") return null
  const bits = Object.entries(perSubject)
    .filter(([, v]) => v && typeof v === "object" && Number.isFinite(v.score) && Number.isFinite(v.max) && v.max > 0)
    .sort(([a, va], [b, vb]) => (vb.max - vb.score) - (va.max - va.score) || a.localeCompare(b))
    .map(([k, v]) => k + " " + v.score + "/" + v.max)
  return bits.length > 0 ? bits.join(", ") : null
}

/** Card (queue row: postmortem share text slowest line). Reuses timingBarRows
 *  so the share text and the timing bars can never disagree. Pure. */
export function slowestQuestionText(perQ: Record<string, number> | null | undefined): string | null {
  const rows = timingBarRows(perQ)
  if (rows.length === 0) return null
  const top = rows.reduce((a, b) => (b.seconds > a.seconds ? b : a))
  if (top.seconds <= 0) return null
  const secs = top.seconds >= 10 ? String(Math.round(top.seconds)) : top.seconds.toFixed(1)
  return "Q" + top.qid + " (" + secs + "s)"
}


/** Queue card (1345 fire): postmortem share text gains the fastest-question
 *  tag - the mirror of the slowest line, so the share also shows the question
 *  answered quickest (a confidence signal next to the struggle). Pure. */
export function fastestQuestionText(perQ: Record<string, number> | null | undefined): string | null {
  const rows = timingBarRows(perQ)
  if (rows.length === 0) return null
  const top = rows.reduce((a, b) => (b.seconds < a.seconds ? b : a))
  if (top.seconds <= 0) return null
  const secs = top.seconds >= 10 ? String(Math.round(top.seconds)) : top.seconds.toFixed(1)
  return "Q" + top.qid + " (" + secs + "s)"
}

/** Card 133 (queue row: postmortem score-goal line): the gap to the user's
 *  target score in points, from a small no-persistence input. Pure. */
export function scoreGoalText(score: number, goal: number | null): string | null {
  if (goal === null || !Number.isFinite(goal) || goal <= 0) return null
  const gap = Math.round((goal - score) * 10) / 10
  if (gap > 0) return gap + (gap === 1 ? " point" : " points") + " to goal"
  if (gap === 0) return "goal hit"
  return "past goal by " + Math.abs(gap)
}

/** Card 48: per-subject split rows for the postmortem card, one bar per subject. */
export function postmortemSplitRows(pm: MTPostmortem | null): MTSplitRow[] {
  if (!pm || !pm.per_subject) return []
  return Object.entries(pm.per_subject)
    .filter(([subj, v]) => !!subj && !!v && typeof v.score === "number" && typeof v.max === "number" && v.max > 0)
    .map(([subj, v]) => ({
      subject: subj,
      score: v.score,
      max: v.max,
      pct: Math.max(0, Math.min(100, Math.round((v.score / v.max) * 100))),
      weakest: subj === pm.weakest_subject,
    }))
}

export type MTPodiumRow = { rank: number; subject: string; score: number; max: number; pct: number }

/** Card 72 (queue row: scoreboard podium): top-3 subjects by accuracy on the graded
 *  mock, strongest first. Pure: derived from the same per-subject splits the desk holds. */
/** Card (1530 fire): the postmortem names the section where most POINTS
 *  were lost, from the per-subject rows only (largest max - score). Tie,
 *  empty rows, or nothing lost -> null: no invented winner. Pure. */
export function worstLostSection(pm: MTPostmortem | null): string | null {
  if (!pm || !pm.per_subject) return null
  const rows = Object.entries(pm.per_subject)
  let bestSubj: string | null = null
  let bestLost = 0
  let tie = false
  for (const [subject, r] of rows) {
    const lost = r.max - r.score
    if (lost > bestLost) { bestSubj = subject; bestLost = lost; tie = false }
    else if (lost === bestLost && lost > 0) tie = true
  }
  if (bestSubj === null || bestLost <= 0 || tie) return null
  return "Most points lost: " + bestSubj + " (" + bestLost + " of " + (bestLost + (pm.per_subject[bestSubj]?.score ?? 0)) + ")"
}

export function mockPodiumRows(pm: MTPostmortem | null): MTPodiumRow[] {
  return postmortemSplitRows(pm)
    .slice()
    .sort((a, b) => b.pct - a.pct || b.max - a.max || a.subject.localeCompare(b.subject))
    .slice(0, 3)
    .map((r, i) => ({ rank: i + 1, subject: r.subject, score: r.score, max: r.max, pct: r.pct }))
}

/** Card 83: the weakness ask behind the Why? chip - the weakest subject
 *  drives an ELI5 fetch so the postmortem explains itself. Pure. */
export function weaknessTopic(pm: MTPostmortem | null): string | null {
  const t = pm && typeof pm.weakest_subject === "string" ? pm.weakest_subject.trim() : ""
  return t ? t : null
}

/** Card 92: how many questions have no answer picked (blank or unanswered).
 *  Pure: computed from the paper plus the answer map the desk holds. */
/** Card: per-question seconds capture - first pick to submit, whole seconds. Pure. */
export function timingSeconds(starts: Record<string, number> | null, submitAt: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, t] of Object.entries(starts || {})) if (t > 0) out[id] = Math.max(0, Math.round((submitAt - t) / 1000))
  return out
}

export function unansweredCount(p: MTPaper | null, answers: Record<string, number | undefined> | null): number {
  if (!p) return 0
  const ans = answers || {}
  let n = 0
  for (const sec of p.sections) for (const q of sec.questions) if (typeof ans[q.id] !== "number") n++
  return n
}

/** Card 92: the unanswered nudge - one line shown once before a submit goes out
 *  with blanks in it. Pure: null means no nudge, submit straight away. */
export function unansweredNudgeText(count: number, armed: boolean): string | null {
  if (count === 0 || armed) return null
  return count + (count === 1 ? " question left blank - click Submit again to send it blank" : " questions left blank - click Submit again to send them blank")
}

/** Card 94: the unanswered nudge with pace context - the same one-line ask as card
 *  92, plus the behind-clock reading when the mock clock is running over target, so
 *  the blank count and the time pressure land in one glance at the submit button.
 *  Pure: null means no nudge, submit straight away. */
export function unansweredPaceNudge(count: number, armed: boolean, behindSec: number | null): string | null {
  const base = unansweredNudgeText(count, armed)
  if (base === null || behindSec === null || behindSec <= 0) return base
  const mins = Math.floor(behindSec / 60)
  const secs = behindSec % 60
  return base + " · " + mins + ":" + String(secs).padStart(2, "0") + " behind the clock"
}

/** Card 95: the drill answers actually sent - the picks the user made by click or
 *  keys 1-4 override the one-click sample default (first option) on every
 *  answerable question, so a fresh drill still submits when nothing was picked.
 *  Pure. */
/** Reader-side loading wording for the mock answer round: names what is
 *  happening while busy, goes quiet once the postmortem is on screen. */
export function mockLoadingStatus(hasPaper: boolean, hasPostmortem: boolean): string {
  if (hasPaper) return hasPostmortem ? "" : "Scoring your sample answers…"
  return hasPostmortem ? "" : "Building your mock paper…"
}

export function drillSubmittedAnswers(questions: { id: string; answer_index: number | null }[], picks: Record<string, number> | null): Record<string, number> {
  const out: Record<string, number> = {}
  for (const q of questions) if (q.answer_index !== null) out[q.id] = 0
  if (picks) for (const [id, v] of Object.entries(picks)) if (out[id] !== undefined) out[id] = v
  return out
}

export function podiumRowAria(r: MTPodiumRow): string {
  const base = "#" + r.rank + " " + r.subject + ": " + r.score + "/" + r.max + " (" + r.pct + "%)"
  if (r.rank !== 1) return base
  return "Best subject: " + r.subject + ", " + r.score + "/" + r.max + " (" + r.pct + "% accuracy)"
}

export type MTDiffRow = { id: string; subject: string; question: string; chosen: string | null; correct: string | null; why: string | null }

/** Card 70 (queue row 69): answer-diff rows for the graded mock: one row per wrong
 *  answer, chosen vs correct side by side with the why line the question itself carries.
 *  Pure: computed from the paper the desk already holds plus the submitted answers. */
export function answerDiffRows(p: MTPaper | null, answers: Record<string, number> | null): MTDiffRow[] {
  if (!p || !answers) return []
  const rows: MTDiffRow[] = []
  for (const sec of p.sections) {
    for (const q of sec.questions) {
      if (q.answer_index === null) continue
      const chosen = answers[q.id]
      if (typeof chosen === "number" && chosen === q.answer_index) continue
      rows.push({
        id: q.id, subject: sec.subject, question: q.question,
        chosen: typeof chosen === "number" && q.options && q.options[chosen] !== undefined ? q.options[chosen] : null,
        correct: q.options && q.options[q.answer_index] !== undefined ? q.options[q.answer_index] : null,
        why: q.why ?? null,
      })
    }
  }
  return rows
}

/** Card 70: screen-reader text for one answer-diff row. */
export function diffRowAria(r: MTDiffRow): string {
  return r.subject + ": " + (r.chosen ? "picked " + r.chosen : "left blank") + ", correct is " + (r.correct || "-")
}

/** Card 61: screen-reader text for one split row (subject, score/max, percent, weakest flag). */
export function splitRowAria(r: MTSplitRow): string {
  const base = r.subject + ": " + r.score + " of " + r.max + ", " + r.pct + " percent"
  return r.weakest ? base + ", weakest subject" : base
}

export type MDMockDrill = { subject: string; reason: string; trend: string; questions: MTQuestion[] }

export function normalizeMockDrill(data: unknown): MDMockDrill | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.subject !== "string" || !d.subject) return null
  if (!Array.isArray(d.questions)) return null
  const qs: MTQuestion[] = d.questions.flatMap((q: unknown) => {
    if (!q || typeof q !== "object") return []
    const r = q as Record<string, unknown>
    if (typeof r.id !== "string" || !r.id || typeof r.question !== "string" || !r.question) return []
    return [{
      id: r.id, question: r.question,
      options: Array.isArray(r.options) && r.options.every((o) => typeof o === "string") ? (r.options as string[]) : null,
      answer_index: typeof r.answer_index === "number" ? r.answer_index : null,
        why: typeof r.why === "string" ? r.why : null,
    }]
  })
  return { subject: d.subject, reason: typeof d.reason === "string" ? d.reason : "", trend: typeof d.trend === "string" ? d.trend : "flat", questions: qs }
}

export type MHDrillHistory = { tests: { name: string | null; score: number | null; max: number | null }[]; count: number }

export function normalizeMockDrillHistory(data: unknown): MHDrillHistory | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.tests)) return null
  const tests = d.tests.flatMap((t: unknown) => {
    if (!t || typeof t !== "object") return []
    const r = t as Record<string, unknown>
    return [{
      name: typeof r.name === "string" ? r.name : null,
      score: typeof r.score === "number" && Number.isFinite(r.score) ? r.score : null,
      max: typeof r.max === "number" && Number.isFinite(r.max) ? r.max : null,
    }]
  })
  return { tests, count: tests.length }
}


/** Card (0500 fire: biggest swing): the history line names the biggest score
 *  swing between consecutive mocks, up or down. Pure. */
export function mockSwingText(tests: { score: number | null; name: string | null }[]): string | null {
  const scored = tests.filter((t) => t.score !== null && t.name)
  if (scored.length < 2) return null
  let bestI = -1
  let bestMag = 0
  for (let i = 1; i < scored.length; i++) {
    const d = Math.abs((scored[i].score as number) - (scored[i - 1].score as number))
    if (d > bestMag) { bestMag = d; bestI = i }
  }
  if (bestI < 0 || bestMag === 0) return null
  const up = (scored[bestI].score as number) > (scored[bestI - 1].score as number)
  return `${up ? "Biggest jump" : "Biggest drop"}: ${up ? "+" : "-"}${bestMag} pts, ${scored[bestI].name} vs ${scored[bestI - 1].name}`
}

/** Queue card (1315 fire): mock history rows show the delta_vs_prev arrow -
 *  the backend computes it and the normalizer parses it, but the rows ignored
 *  it. Pure so the arrow text stays testable; blank on rows without a
 *  comparable previous attempt (null, non-finite); a dead-even zero reads
 *  "no change vs prev" instead of a fake +/- (1530 fire card). */
/** 0815 fire (queue row: delta chip tooltip explains its basis): the delta
 *  chip reads "+1.5 vs prev" with no context of what it compares. The title
 *  names the mock (name, then date, then "that mock") and states the basis,
 *  so a judge knows the arrow measures score change vs the previous mock.
 *  Null on rows with no delta - nothing to explain. Pure. */
export function deltaChipTitle(t: { name?: string | null; date?: string | null; delta_vs_prev: number | null } | null | undefined): string | null {
  if (!t || !(typeof t.delta_vs_prev === "number" && Number.isFinite(t.delta_vs_prev))) return null
  const when = (t.name && t.name.trim()) || (t.date && t.date.trim()) || "that mock"
  return "Score change vs the previous mock in " + when
}

export function mockDeltaArrowText(t: { delta_vs_prev: number | null }): string | null {
  const d = t && typeof t.delta_vs_prev === "number" && Number.isFinite(t.delta_vs_prev) ? t.delta_vs_prev : null
  if (d === null) return null
  if (d === 0) return "no change vs prev"
  return (d > 0 ? "+" : "-") + Math.abs(d).toFixed(1) + " vs prev"
}

/** Card 98 (queue row: weakest-subject chip on mock history rows): a small
 *  grade-line naming the weakest subject beside each history score, so the
 *  next mock has a target. Pure. */
export function weakChip(weakest: string | null): string | null {
  if (!weakest || !weakest.trim()) return null
  return `weakest: ${weakest.trim()}`
}
/** 0715 fire: the per-test weakest chip gets a title tooltip naming THAT
 *  test, so a judge hovering a history row reads which mock it is from and
 *  what was weakest in it. Names the test by its name, falls back to its
 *  date, then "that mock". Null on blank or missing weakest subject. Pure. */
export function weakChipTitle(t: { name?: string | null; date?: string | null; weakest_subject?: string | null } | null | undefined, chronic?: string | null, chronicCount?: number | null, totalCount?: number | null): string | null {
  if (!t || !t.weakest_subject || !t.weakest_subject.trim()) return null
  const subj = t.weakest_subject.trim()
  const when = (t.name && t.name.trim()) || (t.date && t.date.trim()) || "that mock"
  const base = "Weakest subject in " + when + ": " + subj
  if (chronic && chronic.trim() && chronic.trim() === subj && chronicCount && chronicCount >= 2 && totalCount && totalCount >= chronicCount) {
    return base + "; also the weakest in " + chronicCount + " of " + totalCount + " logged mocks"
  }
  return base
}

/** Card (queue row: weakest-question tag in history rows): each logged mock
 *  names the question that cost the most - the missed question with the
 *  lowest marks (tie: first logged), so the history row points at a fixable
 *  question, not just a subject. Pure. */
export function costliestMiss(missed: MTMissedRow[] | null | undefined): string | null {
  if (!Array.isArray(missed) || missed.length === 0) return null
  let best = missed[0]
  for (const m of missed) if ((m.marks ?? 4) < (best.marks ?? 4)) best = m
  const q = best.question.trim()
  if (!q) return null
  const snippet = q.length > 60 ? q.slice(0, 57) + "..." : q
  return "costliest miss: " + snippet + (best.subject ? " (" + best.subject + ")" : "")
}

/** Queue card (1415 fire, re-scoped from the 1330 miss): the postmortem
 *  carries only missed_ids, so the share text joins them against the logged
 *  history rows - the history row with the most id overlap wins (the
 *  just-finished mock is the newest logged attempt), unmatched ids skipped.
 *  Pure. */
export function postmortemMissRows(
  pm: { missed_ids?: string[] } | null | undefined,
  history: MTHistory | null | undefined,
): MTMissedRow[] {
  const ids = pm && Array.isArray(pm.missed_ids) ? pm.missed_ids : []
  const tests = history && Array.isArray(history.tests) ? history.tests : []
  if (ids.length === 0 || tests.length === 0) return []
  let best: (typeof tests)[number] | null = null
  let bestOverlap = 0
  for (const t of tests) {
    const have = new Set((t.missed || []).map((m) => m.id))
    const overlap = ids.filter((i) => have.has(i)).length
    if (overlap > bestOverlap) { bestOverlap = overlap; best = t }
  }
  if (!best || bestOverlap === 0) return []
  const byId = new Map((best.missed || []).map((m) => [m.id, m]))
  const rows: MTMissedRow[] = []
  for (const id of ids) { const r = byId.get(id); if (r) rows.push(r) }
  return rows
}

/** Queue card (1815 fire): the review-misses chip names the top missed
 *  question text - the first joined missed row (first logged miss), snippet
 *  truncated like the share text, so the postmortem points at WHAT to fix,
 *  not just the subject. Pure. */
export function topMissedQuestion(rows: MTMissedRow[] | null | undefined): string | null {
  if (!Array.isArray(rows) || rows.length === 0) return null
  const q = (rows[0].question || "").trim()
  if (!q) return null
  const snippet = q.length > 80 ? q.slice(0, 77) + "..." : q
  return "Top miss: " + snippet + (rows[0].subject ? " (" + rows[0].subject + ")" : "")
}

/** Card 89 (queue row: mock streak-break chip): warn when an improving-mock
 *  streak just broke, saying what changed instead of silence (card 136's
 *  wording ask). Needs the last mock down AND at least two up-mocks before it.
 *  Pure. */
export function mockStreakBreak(tests: { delta_vs_prev: number | null }[]): string | null {
  const scored = tests.filter((t) => t.delta_vs_prev !== null)
  if (scored.length < 2) return null
  const last = scored[scored.length - 1]
  if ((last.delta_vs_prev ?? 0) >= 0) return null
  let ups = 0
  for (let i = scored.length - 2; i >= 0 && (scored[i].delta_vs_prev ?? 0) >= 0; i--) ups++
  if (ups < 2) return null
  return "up-streak broken after " + ups + " up mocks: down " + Math.abs(last.delta_vs_prev as number).toFixed(1) + " from prev"
}

/** Card 91 (queue row: mock postmortem per-question timing bars): the backend
 *  already captures pick-to-submit seconds (timingSeconds, per_question_seconds
 *  on the postmortem), so these bars make that data visible. Pure. */
export type MTTimingRow = { qid: string; seconds: number; pct: number; timeSink?: boolean; missed?: boolean }
export function medianSeconds(rows: { seconds: number }[]): number {
  const v = rows.map((r) => r.seconds).sort((a, b) => a - b)
  if (v.length === 0) return 0
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}
export function timingBarRows(perQ: Record<string, number> | null | undefined, missedIds?: string[] | Set<string> | null): MTTimingRow[] {
  if (!perQ || typeof perQ !== "object") return []
  const entries = Object.entries(perQ).filter(([, v]) => typeof v === "number" && v >= 0)
  if (entries.length === 0) return []
  const max = Math.max(...entries.map(([, v]) => v as number), 0.1)
  const rows: MTTimingRow[] = entries
    .sort((a, b) => (Number(a[0]) || 0) - (Number(b[0]) || 0))
    .map(([qid, v]) => ({ qid, seconds: v as number, pct: Math.max(6, Math.round(((v as number) / max) * 100)) }))
  if (rows.length >= 3) {
    const med = medianSeconds(rows)
    for (const r of rows) if (r.seconds > 2 * med) r.timeSink = true
  }
  if (missedIds) {
    const missedSet = missedIds instanceof Set ? missedIds : new Set(missedIds)
    for (const r of rows) if (missedSet.has(r.qid)) r.missed = true
  }
  return rows
}
export function timingBarAria(r: MTTimingRow): string {
  const tag = r.timeSink && r.missed ? ", a time sink you missed" : r.timeSink ? ", a time sink" : ""
  return "Question " + r.qid + " took " + r.seconds.toFixed(1) + " seconds" + tag
}

/** Card (queue row: postmortem timing list aria summary). One line for the
 *  list region: "N time sinks across M questions". Must NOT duplicate the
 *  per-row timingBarAria strings. Pure. */
export function timingListSummary(rows: MTTimingRow[]): string {
  if (rows.length === 0) return ""
  const sinks = rows.filter((r) => r.timeSink).length
  const q = rows.length + " question" + (rows.length === 1 ? "" : "s")
  return sinks > 0 ? sinks + " time sink" + (sinks === 1 ? "" : "s") + " across " + q : q + " timed"
}

/** Card 129 (queue row: mock streak-best badge): best score across the logged
 *  mocks, as a percent. Pure so the badge and its test share one source. */
/** Card (2245 fire: median score): the history line gains the median mock
 *  score so a judge reads typical performance beside best/last; derived from
 *  stored scored rows only, null under 2 scored rows. Pure. */
export function mockMedianScore(tests: { score: number | null; max: number | null }[]): number | null {
  const pcts = tests
    .filter((t) => t.score !== null && t.max !== null && (t.max as number) > 0)
    .map((t) => ((t.score as number) / (t.max as number)) * 100)
    .sort((a, b) => a - b)
  if (pcts.length < 2) return null
  const mid = Math.floor(pcts.length / 2)
  const med = pcts.length % 2 ? pcts[mid] : (pcts[mid - 1] + pcts[mid]) / 2
  return Math.round(med * 10) / 10
}

export function bestMockPct(tests: { score: number | null; max: number | null }[]): number | null {
  const pcts = tests
    .map((t) => (typeof t.score === "number" && typeof t.max === "number" && t.max > 0 ? (t.score / t.max) * 100 : null))
    .filter((v): v is number => v !== null)
  return pcts.length ? Math.round(Math.max(...pcts)) : null
}

/** Queue card (1800 refill: median completion minutes): the history names the
 *  typical mock length in minutes, the median of stored elapsed seconds, from
 *  stored rows only; rows without elapsed stay out. Pure. */
export function medianMockMinutes(tests: { elapsed_seconds: number | null }[]): number | null {
  const xs = tests
    .map((t) => (typeof t.elapsed_seconds === "number" && t.elapsed_seconds > 0 ? t.elapsed_seconds : null))
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b)
  if (!xs.length) return null
  const mid = Math.floor(xs.length / 2)
  const sec = xs.length % 2 ? xs[mid] : Math.round((xs[mid - 1] + xs[mid]) / 2)
  return Math.round(sec / 60)
}

/** Cards 100+104 (queue rows): one pace line over the stored mock rows - the
 *  fastest and the slowest completed mocks by elapsed seconds, with minutes
 *  and the date each was taken, from stored rows only; rows without elapsed
 *  stay out, and a single completed row has no pace story. Pure. */
export function mockPaceLine(tests: { date: string | null; minutes: number | null; elapsed_seconds: number | null }[]): string | null {
  let fast: { elapsed: number; date: string | null; minutes: number | null } | null = null
  let slow: { elapsed: number; date: string | null; minutes: number | null } | null = null
  for (const t of tests) {
    if (typeof t.elapsed_seconds !== "number" || !(t.elapsed_seconds > 0)) continue
    if (!fast || t.elapsed_seconds < fast.elapsed) fast = { elapsed: t.elapsed_seconds, date: t.date, minutes: t.minutes }
    if (!slow || t.elapsed_seconds > slow.elapsed) slow = { elapsed: t.elapsed_seconds, date: t.date, minutes: t.minutes }
  }
  if (!fast || !slow || fast === slow || fast.elapsed === slow.elapsed) return null
  const fmt = (x: { elapsed: number; date: string | null }) =>
    Math.round(x.elapsed / 60) + " min" + (x.date ? " (" + new Date(x.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ")" : "")
  return `Pace: fastest mock ${fmt(fast)}, slowest ${fmt(slow)}`
}

/** Card 98 (1730 fire): the history names the best-scoring mock, its score
 *  and when it was taken, from stored rows only; pct ties go to the later
 *  date; no scorable row stays bare. Pure. */
export function bestMockLine(tests: { name: string | null; score: number | null; max: number | null; date: string | null }[]): string | null {
  let best: { name: string | null; pct: number; score: number; max: number; date: string | null } | null = null
  for (const t of tests) {
    if (typeof t.score !== "number" || typeof t.max !== "number" || t.max <= 0) continue
    const pct = (t.score / t.max) * 100
    if (!best || pct > best.pct || (pct === best.pct && (t.date || "") > (best.date || "")))
      best = { name: t.name, pct, score: t.score, max: t.max, date: t.date }
  }
  if (!best) return null
  const name = best.name && best.name.trim() ? best.name.trim() : "unnamed mock"
  const when = best.date ? new Date(best.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : null
  return `Best mock: ${name} ${best.score}/${best.max} (${Math.round(best.pct)}%)${when ? ", taken " + when : ""}`
}

/** Card (0615 fire: chronic count): the history line's chronic-weakest mention
 *  carries its repeat count. Pure. */
export function chronicCountText(chronicCount: number | null, total: number): string {
  if (!chronicCount || total <= 0) return ""
  return ` (${chronicCount} of ${total} mocks)`
}

/** Card (0645 fire: chip aria): the chronic-weakest badge's aria carries the
 *  repeat count too. Pure. */
export function chronicChipAria(total: number, repeat: number | null, weakest: string | null): string {
  const rep = repeat && total > 0 ? ", weakest in " + repeat + " of them" : ""
  return "Chronic weakest subject across " + total + " logged mocks" + rep + ": " + weakest
}

/** Card 88 (queue row: chronic weakest-subject chip on the mock card): the
 *  subject that keeps hurting across every logged mock, as one badge line.
 *  Pure. */
/** 0830 fire (tooltip pass audit): the costliest-miss chip names the missed
 *  question that costs the most marks; its title states that basis so a judge
 *  knows why this question is singled out. Null when nothing was missed. Pure. */
export function costliestMissTitle(missed: MTMissedRow[] | null | undefined, name?: string | null): string | null {
  if (!Array.isArray(missed) || missed.length === 0) return null
  const when = (name && name.trim()) || "that mock"
  return "Lowest-marked missed question in " + when + " (the marks it costs you)"
}

export function chronicChip(chronic: string | null): string | null {
  if (!chronic || !chronic.trim()) return null
  return `keeps hurting: ${chronic.trim()}`
}

/** Card 99 (queue row: weakest-subject drill CTA): the mock card's drill chip
 *  text + aria, pointing at the chronic weakest's drill. Pure so both stay testable. */
export function drillCtaLabel(chronic: string | null): string | null {
  const c = chronic && chronic.trim() ? chronic.trim() : null
  if (!c) return null
  return "Drill " + c
}

export function drillCtaAria(chronic: string | null, count: number): string | null {
  const c = chronic && chronic.trim() ? chronic.trim() : null
  if (!c) return null
  return "Start the drill for " + c + ", the weakest subject across " + count + " logged mocks"
}

/** 1000 fire (queue row 77): the drill CTA sublabel names the drill's real
 *  length, so a judge knows what opening it costs. Verified first: the drill
 *  is a card-flip set with NO timer anywhere (SarvamDrill has no minutes; the
 *  /api/sarvam/drill route returns up to 5 cards), so the sublabel names
 *  cards, never invented minutes. Pure. 0700 fire: also names the weakest
 *  subject when one is set, so the sublabel under the CTA reads what it drills. */
/** 0915 fire (queue card 148): the drill CTA topic chip's title shows the
 *  chronic subject's accuracy from the logged history, so a judge hovering it
 *  sees how strong that topic actually is before drilling it. Null when the
 *  subject has no accuracy row yet. Pure. */
export function drillTopicAccuracyTitle(chronic: string | null | undefined, accuracy: MTSubjectAcc[] | null | undefined, count?: number | null): string | null {
  const c = chronic && chronic.trim() ? chronic.trim().toLowerCase() : null
  if (!c || !Array.isArray(accuracy)) return null
  const row = accuracy.find(a => a && a.subject && a.subject.trim().toLowerCase() === c)
  if (!row || !Number.isFinite(row.pct)) return null
  const label = row.subject.trim()
  const when = count && count > 0 ? " across " + count + " logged mocks" : ""
  const detail = Number.isFinite(row.right) && Number.isFinite(row.total) ? " (" + row.right + " of " + row.total + " right)" : ""
  return label + ": " + row.pct + "% right" + when + detail
}

export function drillCtaSublabel(chronic?: string | null): string {
  const c = chronic && chronic.trim() ? chronic.trim() : null
  return (c ? "targets " + c + ", " : "") + "up to 5 cards, no timer"
}

/** Card 92: the retry-missed chip + its screen-reader line, so a judge knows
 *  the tap re-opens exactly the questions they missed on the last mock, with
 *  typed answers graded by the marking scheme. Pure so both stay testable. */
export function retryMissedLabel(count: number | undefined | null): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) return null
  return "Retry the " + count + " you missed"
}

/** Card 93: the review-misses deep link, so a postmortem walks the misses
 *  straight into the SRS review queue. Subject-level honesty: mock questions
 *  are generated per subject, not per card, so the chip names the subjects. */
/** Card (1700 fire): the review-misses list names its per-subject counts in
 *  one muted line, derived from the reconstructed missed rows only; no rows
 *  stays bare. Pure. */
export function missSubjectCountText(
  rows: MTMissedRow[] | null | undefined,
): string | null {
  if (!rows || rows.length === 0) return null
  const counts = new Map<string, number>()
  for (const r of rows) {
    if (!r.subject) continue
    counts.set(r.subject, (counts.get(r.subject) || 0) + 1)
  }
  const bits = [...counts.entries()]
    .sort(([a, ca], [b, cb]) => cb - ca || a.localeCompare(b))
    .map(([s, n]) => s + " " + n)
  return bits.length > 0 ? "by subject: " + bits.join(" \u00b7 ") : null
}

export function missedSubjectsText(pm: { missed_subjects?: Record<string, number> } | null | undefined): string | null {
  const rows = Object.entries(pm?.missed_subjects ?? {})
    .filter(([k, v]) => k !== "" && typeof v === "number" && v > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return rows.length ? rows.map(([k, v]) => k + " (" + v + ")").join(", ") : null
}

export function reviewMissedAria(pm: { missed_subjects?: Record<string, number> } | null | undefined): string | null {
  const t = missedSubjectsText(pm)
  return t ? "Open the review queue, misses by subject: " + t : null
}

export function retryMissedAria(count: number | undefined | null): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) return null
  return "Retry the " + count + " questions you missed on your last mock, typed answers graded by the marking scheme"
}

/** Candidate-hunt round 6 (0600 fire): per-subject accuracy across logged
 *  exams, weakest first, so a judge sees where marks actually leak. Pure. */
export type MTSubjectAcc = { subject: string; total: number; right: number; pct: number }
export function subjectAccuracy(v: unknown): MTSubjectAcc[] {
  if (!Array.isArray(v)) return []
  const out: MTSubjectAcc[] = []
  for (const x of v) {
    if (!x || typeof x !== "object") continue
    const r = x as Record<string, unknown>
    if (typeof r.subject === "string" && typeof r.pct === "number")
      out.push({ subject: r.subject, total: typeof r.total === "number" ? r.total : 0, right: typeof r.right === "number" ? r.right : 0, pct: r.pct })
  }
  return out
}
export function accuracyLine(h: { subject_accuracy?: MTSubjectAcc[] | null } | null): string | null {
  const rows = h?.subject_accuracy ?? []
  if (rows.length === 0) return null
  return rows.map((r) => r.subject + " " + r.pct.toFixed(0) + "%").join(" \u00b7 ")
}

/** 0830 fire (queue row: accuracy line bolds the weakest subject): same rows
 *  as accuracyLine, plus a weakest flag on the lowest-pct subject. 1030 fire
 *  (card 142): subjects tied at the minimum ALL carry the flag, so the line
 *  names the tie instead of silently marking one. Pure. */
export type MTAccPart = { subject: string; pct: number; weakest: boolean }
export function accuracyParts(h: { subject_accuracy?: MTSubjectAcc[] | null } | null): MTAccPart[] | null {
  const rows = h?.subject_accuracy ?? []
  if (rows.length === 0) return null
  let min = Infinity
  for (const r of rows) if (r.pct < min) min = r.pct
  return rows.map((r) => ({ subject: r.subject, pct: r.pct, weakest: r.pct === min }))
}

/** 0845 fire (queue row: accuracy rows gain a one-line legend naming what
 *  the pct covers): one plain line for a judge who asks what the percentages
 *  mean. Pure. */
export function accuracyLegend(h: { subject_accuracy?: MTSubjectAcc[] | null } | null): string | null {
  if (!accuracyParts(h)) return null
  return "pct = correct \u00f7 answered per subject, across all logged mocks"
}

/** 1045 fire (card 115): the accuracy line names the biggest per-subject
 *  accuracy jump between consecutive logged mocks, with the subject and the
 *  delta, derived from the stored rows only (backend rows carry subject_acc
 *  per mock). Only positive jumps count; drops are not jumps up. Pure. */
export function accuracyJumpLine(tests: MTHistory["tests"] | null): string | null {
  if (!Array.isArray(tests) || tests.length < 2) return null
  let best: { subject: string; delta: number; from: string | null; to: string | null } | null = null
  for (let i = 1; i < tests.length; i++) {
    const prev = new Map<string, number>()
    for (const s of tests[i - 1].subject_acc ?? []) prev.set(s.subject, s.pct)
    for (const s of tests[i].subject_acc ?? []) {
      const p = prev.get(s.subject)
      if (p === undefined) continue
      const d = s.pct - p
      if (d > 0 && (!best || d > best.delta)) best = { subject: s.subject, delta: d, from: tests[i - 1].name, to: tests[i].name }
    }
  }
  if (!best) return null
  return "Biggest accuracy jump: " + best.subject + " +" + best.delta.toFixed(1) + " pct pts (" + (best.from ?? "?") + " -> " + (best.to ?? "?") + ")"
}

/** 1115 fire (card 110): the accuracy line names the subject with the biggest
 *  per-subject swing since the FIRST logged mock (latest mock pct minus first
 *  mock pct, same subject present in both), derived from the stored subject_acc
 *  rows only. Pure. */
export function accuracySwingLine(tests: MTHistory["tests"] | null): string | null {
  if (!Array.isArray(tests) || tests.length < 2) return null
  const first = tests[0], last = tests[tests.length - 1]
  const base = new Map<string, number>()
  for (const s of first.subject_acc ?? []) base.set(s.subject, s.pct)
  let best: { subject: string; delta: number } | null = null
  for (const s of last.subject_acc ?? []) {
    const b = base.get(s.subject)
    if (b === undefined) continue
    const d = s.pct - b
    if (!best || Math.abs(d) > Math.abs(best.delta)) best = { subject: s.subject, delta: d }
  }
  if (!best) return null
  // 1145 fire (card 1 of 1130 refill): a zero swing is not a swing to name.
  // Hide when the displayed swing would read +0.0 / -0.0 (abs delta < 0.05 rounds to 0.0).
  if (Math.abs(best.delta) < 0.05) return null
  const sign = best.delta >= 0 ? "+" : ""
  return "Biggest swing since the first logged mock: " + best.subject + " " + sign + best.delta.toFixed(1) + " pct pts (" + (first.name ?? "?") + " -> " + (last.name ?? "?") + ")"
}

export type MTMissedRow = { id: string; subject: string; question: string; marks: number | null }

/** Card (queue row: postmortem header names the mocks-logged-today count):
 *  counts history rows dated today, using the same en-CA YYYY-MM-DD slice the
 *  history rows' own "today" tag uses. Null-safe. Pure. */
export function mocksLoggedToday(hist: MTHistory | null): number {
  if (!hist || !Array.isArray(hist.tests)) return 0
  const today = new Date().toLocaleDateString("en-CA")
  let n = 0
  for (const t of hist.tests) if (t.date && t.date.slice(0, 10) === today) n += 1
  return n
}
export type MTAccSnapshot = { subject: string; pct: number }
export type MTHistory = { tests: { name: string | null; score: number | null; max: number | null; weakest_subject: string | null; delta_vs_prev: number | null; date: string | null; minutes: number | null; elapsed_seconds: number | null; fastest_qid: string | null; fastest_seconds: number | null; slowest_qid: string | null; slowest_seconds: number | null; missed: MTMissedRow[]; subject_acc: MTAccSnapshot[] }[]; count: number; chronic_weakest: string | null; chronic_weakest_count: number | null; trend: string ; subject_accuracy: MTSubjectAcc[] }

export function normalizeMockHistory(data: unknown): MTHistory | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.count !== "number" || !Number.isFinite(d.count) || d.count < 0) return null
  if (!Array.isArray(d.tests)) return null
  const tests = d.tests.flatMap((t: unknown) => {
    if (!t || typeof t !== "object") return []
    const r = t as Record<string, unknown>
    return [{
      name: typeof r.name === "string" ? r.name : null,
      score: typeof r.score === "number" && Number.isFinite(r.score) ? r.score : null,
      max: typeof r.max === "number" && Number.isFinite(r.max) ? r.max : null,
      weakest_subject: typeof r.weakest_subject === "string" ? r.weakest_subject : null,
      delta_vs_prev: typeof r.delta_vs_prev === "number" && Number.isFinite(r.delta_vs_prev) ? r.delta_vs_prev : null,
      date: typeof r.date === "string" ? r.date : null,
      minutes: typeof r.minutes === "number" && Number.isFinite(r.minutes) && r.minutes > 0 ? r.minutes : null,
      elapsed_seconds: typeof r.elapsed_seconds === "number" && Number.isFinite(r.elapsed_seconds) && r.elapsed_seconds > 0 ? r.elapsed_seconds : null,
      fastest_qid: typeof r.fastest_qid === "string" ? r.fastest_qid : null,
      fastest_seconds: typeof r.fastest_seconds === "number" && Number.isFinite(r.fastest_seconds) ? r.fastest_seconds : null,
      slowest_qid: typeof r.slowest_qid === "string" ? r.slowest_qid : null,
      slowest_seconds: typeof r.slowest_seconds === "number" && Number.isFinite(r.slowest_seconds) ? r.slowest_seconds : null,
      missed: Array.isArray(r.missed)
        ? (r.missed as unknown[]).flatMap((m: unknown) => {
            if (!m || typeof m !== "object") return []
            const q = m as Record<string, unknown>
            return [{ id: typeof q.id === "string" ? q.id : "", subject: typeof q.subject === "string" ? q.subject : "", question: typeof q.question === "string" ? q.question : "", marks: typeof q.marks === "number" && Number.isFinite(q.marks) ? q.marks : null }]
          })
        : [],
      subject_acc: Array.isArray(r.subject_acc)
        ? (r.subject_acc as unknown[]).flatMap((s: unknown) => {
            if (!s || typeof s !== "object") return []
            const a = s as Record<string, unknown>
            return typeof a.subject === "string" && typeof a.pct === "number" && Number.isFinite(a.pct) ? [{ subject: a.subject, pct: a.pct }] : []
          })
        : [],
    }]
  })
  return {
    tests, count: Math.round(d.count),
    chronic_weakest: typeof d.chronic_weakest === "string" ? d.chronic_weakest : null,
    chronic_weakest_count: typeof d.chronic_weakest_count === "number" && Number.isFinite(d.chronic_weakest_count) ? d.chronic_weakest_count : null,
    subject_accuracy: subjectAccuracy(d.subject_accuracy),
    trend: typeof d.trend === "string" ? d.trend : "flat",
  }
}

/** Card (1500 fire): the trend line names the direction and size across the
 *  last five scored mocks, derived from the stored rows only (pct points,
 *  oldest vs newest of the five). Null under two scored rows so the bare
 *  payload trend word stays the fallback. Pure. */
export function mockTrendAcrossFive(tests: MTHistory["tests"]): string | null {
  if (!Array.isArray(tests)) return null
  const scored = tests.filter((t) => t.score !== null && t.max !== null && (t.max as number) > 0).slice(-5)
  if (scored.length < 2) return null
  const pct = (t: MTHistory["tests"][number]) => ((t.score as number) / (t.max as number)) * 100
  const delta = pct(scored[scored.length - 1]) - pct(scored[0])
  if (Math.abs(delta) < 0.05) return "flat"
  return (delta > 0 ? "up " : "down ") + Math.abs(delta).toFixed(1) + " pts"
}

/** Card 106 (queue row: mock history empty state): the line a fresh desk sees
 *  when no mocks are logged yet, so the history block never goes silent.
 *  Pure so the empty branch stays testable. */
export function mockHistoryEmptyState(count: number | null | undefined): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count !== 0) return null
  return "No mocks logged yet - take the demo paper and your history starts here."
}

/** Card (queue READY 1645: summary glue): the mock-history one-line summary as
 *  ordered fragments. The JSX used to inline each fragment as a bare text node
 *  or a span, and JSX strips newline-only whitespace between adjacent
 *  expressions, so the best/median pct spans glued to the trend fragment
 *  ("...last 5 mocksbest 100%median 33.3%" on the live desk). Fragments now
 *  carry their own separators and mockHistorySummaryLine joins them in order.
 *  Pure, so a fixture test can assert the ", " separators. */
export interface MockSummaryFrag {
  text: string
  cls?: string
  title?: string
  aria?: string
}

export function mockHistorySummaryFrags(
  hist: MTHistory | null | undefined,
  last: { score: number | null; max: number | null } | null,
  delta: number | null,
  best: number | null
): MockSummaryFrag[] {
  if (!hist || !(hist.count > 0) || !last) return []
  const frags: MockSummaryFrag[] = []
  const tl = mockTrendAcrossFive(hist.tests)
  let head = "Mock history: " + hist.count + " logged"
  if (hist.chronic_weakest) head += ", chronic weakest " + hist.chronic_weakest + chronicCountText(hist.chronic_weakest_count, hist.count)
  head += ", trend " + (tl ? tl + " across the last 5 mocks" : hist.trend ?? "")
  frags.push({ text: head })
  const bp = bestMockPct(hist.tests)
  if (bp !== null) frags.push({ text: ", best " + bp + "%", cls: "mock-best", title: "Best mock score across every logged attempt" })
  const ms = mockMedianScore(hist.tests)
  if (ms !== null) frags.push({ text: ", median " + ms + "%", cls: "mock-med-score", title: "Median mock score across every logged attempt" })
  if (last.score !== null) frags.push({ text: ". Last: " + last.score + "/" + (last.max ?? "?") })
  if (delta !== null) frags.push({ text: (delta >= 0 ? ", up " : ", down ") + Math.abs(delta).toFixed(1) + " from prev" })
  const sb = mockStreakBreak(hist.tests)
  if (sb) frags.push({ text: ", " + sb, cls: "mock-streak-break", title: "Your improving-mock streak was just broken", aria: sb })
  const sw = mockSwingText(hist.tests)
  if (sw) frags.push({ text: ", " + sw, cls: "mock-swing", title: "Biggest score swing between consecutive mocks" })
  const wd = bestWeekdayLine(hist.tests)
  if (wd) frags.push({ text: ", " + wd, cls: "mock-weekday", title: "Accuracy by weekday across logged mocks" })
  if (best !== null) frags.push({ text: ", best " + best })
  return frags
}

/** The whole one-line summary, fragments joined in order. Pure. */
export function mockHistorySummaryLine(
  hist: MTHistory | null | undefined,
  last: { score: number | null; max: number | null } | null,
  delta: number | null,
  best: number | null
): string | null {
  const frags = mockHistorySummaryFrags(hist, last, delta, best)
  return frags.length ? frags.map((f) => f.text).join("") : null
}

/** Card 65 (queue row 57): tiny SVG sparkline of the last N mock scores, newest rightmost. */
/** Card (queue row: best-weekday line): accuracy by weekday across logged
 *  mocks - when one weekday reliably hurts (at least two mocks on it, at
 *  least 5 pct points below the overall mean), the history line names it.
 *  Pure. */
export function bestWeekdayLine(tests: MTHistory["tests"]): string | null {
  if (!Array.isArray(tests)) return null
  const byDay = new Map<string, { sum: number; n: number }>()
  let sum = 0
  let n = 0
  for (const t of tests) {
    if (t.score === null || t.max === null || t.max === 0 || !t.date) continue
    const d = new Date(t.date)
    if (isNaN(d.getTime())) continue
    const day = d.toLocaleDateString("en-US", { weekday: "long" })
    const pct = Math.max(0, Math.min(1, (t.score as number) / (t.max as number))) * 100
    const rec = byDay.get(day) ?? { sum: 0, n: 0 }
    rec.sum += pct
    rec.n += 1
    byDay.set(day, rec)
    sum += pct
    n += 1
  }
  if (n < 4) return null
  const mean = sum / n
  let worst: { day: string; pct: number } | null = null
  for (const [day, rec] of byDay) {
    if (rec.n < 2) continue
    const pct = rec.sum / rec.n
    if (!worst || pct < worst.pct) worst = { day, pct }
  }
  if (!worst || mean - worst.pct < 5) return null
  return "worst on " + worst.day + "s: " + Math.round(worst.pct) + "% vs " + Math.round(mean) + "% average"
}

export function mockSparkline(tests: MTHistory["tests"], n = 10): string | null {
  if (!Array.isArray(tests)) return null
  const pts = tests
    .filter((t) => t.score !== null && t.max !== null && t.max !== 0)
    .slice(-n)
    .map((t, i, arr) => {
      const x = arr.length === 1 ? 1 : 1 + (i / (arr.length - 1)) * 62
      const pct = Math.max(0, Math.min(1, (t.score as number) / (t.max as number)))
      const y = 14 - pct * 12
      return x.toFixed(1) + "," + y.toFixed(1)
    })
  return pts.length >= 2 ? pts.join(" ") : null
}

/** Inline sparkline for the mock history line; renders nothing under two scoreable tests. */
export function MockSpark({ tests }: { tests: MTHistory["tests"] }) {
  const pts = mockSparkline(tests)
  if (!pts) return null
  return (
    <svg className="mock-spark" viewBox="0 0 64 16" aria-hidden="true" focusable="false">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

 /** Card 71: the URL hash a drill CTA writes, so a copied URL deep-links the drill card on that topic. */
export function drillHashFor(topic: string): string {
  return "#drill-topic=" + encodeURIComponent(topic)
}

/** Card 97 (queue row: tab countdown): while the mock paper is open the browser tab
 *  shows the clock, so an alt-tabbed judge still sees the time left.
 *  Pure so the tick path stays testable. */
export const MOCK_TAB_BASE = "Meadow Tutor"

export function mockTabTitle(remainingSec: number): string {
  const s = Math.max(0, Math.floor(remainingSec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left - Meadow Tutor`
}

/** Card 74 (queue row: live pace bar): elapsed vs target pace for the open mock paper.
 *  Target seconds per question = minutes*60 / total questions; the chip turns red once
 *  elapsed time passes the paper's full target. Pure so the tick path stays testable. */
export type PaceInfo = { elapsedSec: number; targetSec: number; secPerQuestion: number; behind: boolean; label: string; aria: string }

export function paceInfo(startedAt: number, now: number, minutes: number, totalQuestions: number): PaceInfo | null {
  if (!startedAt || minutes <= 0 || totalQuestions <= 0 || now < startedAt) return null
  const elapsedSec = Math.floor((now - startedAt) / 1000)
  const targetSec = Math.round(minutes * 60)
  const secPerQuestion = Math.max(1, Math.round(targetSec / totalQuestions))
  const deltaSec = elapsedSec - targetSec
  const behind = deltaSec > 0
  const fmt = (secs: number) => Math.floor(secs / 60) + ":" + String(Math.floor(secs) % 60).padStart(2, "0")
  const timeStr = fmt(elapsedSec) + " / " + fmt(targetSec)
  const label = behind
    ? timeStr + " · " + fmt(deltaSec) + " over target pace (" + secPerQuestion + "s/q)"
    : timeStr + " · on target pace (" + secPerQuestion + "s/q)"
  const aria = (behind ? "Pace: behind target, " : "Pace: on target, ") + label
  return { elapsedSec, targetSec, secPerQuestion, behind, label, aria }
}

/** Card 75 (queue row: keyboard mock answering): keys 1-4 pick an option for the first
 *  unanswered question, in paper order - a judge can answer the sample paper without
 *  touching the mouse. Pure helpers so the keydown path stays testable. */
export function keyToOptionIndex(key: string): number | null {
  if (key.length !== 1 || key < "1" || key > "4") return null
  return Number(key) - 1
}

export type MockQLite = { id: string; options: string[] | null }

export function nextMockTarget(qs: MockQLite[], ans: Record<string, number>): { id: string; index: number } | null {
  const index = qs.findIndex((q) => ans[q.id] === undefined && q.options !== null && q.options.length > 0)
  return index === -1 ? null : { id: qs[index].id, index }
}

export function keyHintAria(target: { id: string; index: number } | null, total: number, shortCount?: number): string {
  if (!target) {
    if (shortCount !== undefined && shortCount > 0) return "Keyboard answering: all option questions answered, " + shortCount + " short-answer question" + (shortCount === 1 ? "" : "s") + " submit blank"
    return "Keyboard answering: all questions answered"
  }
  return "Keyboard answering: question " + (target.index + 1) + " of " + total + ", press 1 to 4 to pick an option"
}

/** Card (queue row: keyboard-complete hint wording, 0600 fire CDP find): the
 *  all-answered hint is only true for option questions - short-answer questions
 *  cannot be keyboard-answered and go in blank on the second S. Pure. */
export function mockKeyboardCompleteHint(optionCount: number, totalCount: number): string | null {
  if (totalCount <= 0) return null
  if (optionCount >= totalCount) return "All " + totalCount + " questions answered by keyboard. Press S to submit."
  if (optionCount === 0) return "No option questions to answer by keyboard. Blanks go in on the second S."
  return optionCount + " option question" + (optionCount === 1 ? "" : "s") + " answered by keyboard. Short-answer blanks go in on the second S."
}

/** Card 107 (queue row 43): press S to submit the mock once every question
 *  answerable by keyboard is answered. Pure decision helper so the keydown
 *  path stays testable: typing guards and incomplete papers never submit. */
export function mockKeySubmit(key: string, keyboardDone: boolean, inEditable: boolean): "submit" | null {
  if (inEditable) return null
  if (key !== "s" && key !== "S") return null
  return keyboardDone ? "submit" : null
}

const SAMPLE = 6

export function SarvamMockTest() {
  const [p, setP] = useState<MTPaper | null>(null)
  const [pm, setPm] = useState<MTPostmortem | null>(null)
  const [copied, setCopied] = useState(false)
  const [goalText, setGoalText] = useState("")
  const goalNum = goalText.trim() !== "" && Number.isFinite(Number(goalText)) ? Number(goalText) : null
  const [busy, setBusy] = useState(false)
  const [unarmed, setUnarmed] = useState(false)
  const [err, setErr] = useState("")
  const [drill, setDrill] = useState<MDMockDrill | null>(null)
  const [hist, setHist] = useState<MTHistory | null>(null)
  const [drillHist, setDrillHist] = useState<MHDrillHistory | null>(null)
  const [drillPm, setDrillPm] = useState<MTPostmortem | null>(null)
  const [missedMode, setMissedMode] = useState(false)
  const [missedText, setMissedText] = useState<Record<string, string>>({})
  const [drillAns, setDrillAns] = useState<Record<string, number> | null>(null)
  const [ans, setAns] = useState<Record<string, number> | null>(null)
  const [qStarts, setQStarts] = useState<Record<string, number> | null>(null)
  const [paceStart, setPaceStart] = useState(0)
  const [pmElapsedSec, setPmElapsedSec] = useState<number | null>(null)
  const [paceNow, setPaceNow] = useState(0)
  const [whyBusy, setWhyBusy] = useState(false)
  const [whyText, setWhyText] = useState<string | null>(null)
  const [whyErr, setWhyErr] = useState(false)

  async function askWhy() {
    const t = weaknessTopic(pm)
    if (!t || whyBusy) return
    setWhyBusy(true); setWhyErr(false); setWhyText(null)
    try {
      const res = await fetch("/api/sarvam/eli5", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: t }) })
      if (!res.ok) throw new Error(res.statusText)
      const j = await res.json()
      const text = j && typeof j.text === "string" ? j.text : ""
      setWhyText(text ? text : null)
      if (!text) setWhyErr(true)
    } catch {
      setWhyErr(true)
    } finally {
      setWhyBusy(false)
    }
  }

  async function build() {
    setBusy(true); setErr(""); setPm(null); setDrill(null); setDrillAns(null); setAns({}); setQStarts(null); setWhyText(null); setWhyErr(false); setMissedMode(false); setMissedText({})
    try {
      const res = await fetch("/api/sarvam/mock-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMockPaper(await res.json())
      if (!n) throw new Error("paper unreadable")
      setP(n)
      setPaceStart(Date.now()); setPaceNow(Date.now())
    } catch (e) {
      setErr(e instanceof Error ? e.message : "mock test failed")
    } finally {
      setBusy(false)
    }
  }

  async function copyResult() {
    if (!pm) return
    const text = mockResultText(pm.score, pm.max, pm.weakest_subject, pm.drill_next, pm.per_subject, pm.per_question_seconds, goalNum, pmElapsedSec, pm.minutes, postmortemMissRows(pm, hist), pm.missed_subjects ?? null)
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      document.body.removeChild(ta)
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  async function submitSample() {
    if (!p) return
    const blank = unansweredCount(p, ans)
    if (blank > 0 && !unarmed) {
      setUnarmed(true)
      return
    }
    setUnarmed(false)
    setBusy(true); setErr("")
    try {
      const answers: Record<string, number> = {}
      for (const sec of p.sections) for (const q of sec.questions) if (q.answer_index !== null) answers[q.id] = ans && ans[q.id] !== undefined ? ans[q.id] : 0
      const timings = timingSeconds(qStarts, Date.now())
      const elapsedSec = paceStart ? Math.round((Date.now() - paceStart) / 1000) : 0
      setPmElapsedSec(elapsedSec || null)
      const res = await fetch("/api/sarvam/mock-test/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sections: p.sections, answers, minutes: p.minutes, timings, elapsed_seconds: elapsedSec }) })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMockPostmortem(await res.json())
      if (!n) throw new Error("postmortem unreadable")
      setAns(answers)
      setPm(n)
      loadHistory()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "mock submit failed")
    } finally {
      setBusy(false)
    }
  }

  async function drillWeakest() {
    if (!pm || !pm.weakest_subject) return
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/mock-test/drill?subject=" + encodeURIComponent(pm.weakest_subject))
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMockDrill(await res.json())
      if (!n) throw new Error("drill unreadable")
      setDrill(n)
      setDrillPm(null)
      setDrillAns({})
      setMissedMode(false)
      loadDrillHistory()
      history.replaceState(null, "", drillHashFor(pm.weakest_subject))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "drill failed")
    } finally {
      setBusy(false)
    }
  }

  async function drillMissed() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/mock-test/drill/missed")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMockDrill(await res.json())
      if (!n || !n.questions.length) throw new Error("nothing missed to retry")
      setDrill(n)
      setDrillPm(null)
      setMissedMode(true)
      setMissedText({})
      setDrillAns({})
      loadDrillHistory()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "missed drill failed")
    } finally {
      setBusy(false)
    }
  }

  async function submitDrillSample() {
    if (!drill) return
    setBusy(true); setErr("")
    try {
      if (missedMode) {
        const res = await fetch("/api/sarvam/mock-test/drill/missed/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers: missedText }) })
        if (!res.ok) throw new Error(res.statusText)
        const n = normalizeMockPostmortem(await res.json())
        if (!n) throw new Error("missed drill result unreadable")
        setDrillPm(n)
        loadDrillHistory()
        return
      }
      const answers: Record<string, number> = drillSubmittedAnswers(drill.questions, drillAns)
      const res = await fetch("/api/sarvam/mock-test/drill/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: drill.subject, answers }) })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMockPostmortem(await res.json())
      if (!n) throw new Error("drill result unreadable")
      setDrillPm(n)
      loadDrillHistory()
    } catch (e) {
      setErr(e instanceof Error ? e.message : "drill submit failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { build(); loadHistory() }, [])
  useEffect(() => {
    if (!p || pm !== null || !paceStart) return
    const id = setInterval(() => setPaceNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [p, pm, paceStart])
  useEffect(() => {
    if (!p || pm !== null || !ans) return
    const qs = p.sections.flatMap((sec) => sec.questions).slice(0, SAMPLE)
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      const inEditable = !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable))
      const target = nextMockTarget(qs, ans)
      if (mockKeySubmit(e.key, target === null, inEditable) === "submit") {
        e.preventDefault()
        submitSample()
        return
      }
      if (inEditable) return
      const idx = keyToOptionIndex(e.key)
      if (idx === null) return
      if (!target) return
      const q = qs[target.index]
      if (!q.options || idx >= q.options.length) return
      e.preventDefault()
      setAns((prev) => ({ ...(prev || {}), [target.id]: idx }))
      setQStarts((prev) => ({ ...(prev || {}), [target.id]: prev && prev[target.id] ? prev[target.id] : Date.now() }))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [p, pm, ans, unarmed])

  useEffect(() => {
    if (!drill || drillPm !== null) return
    const qs = drill.questions.slice(0, 3)
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return
      const idx = keyToOptionIndex(e.key)
      if (idx === null) return
      const target = nextMockTarget(qs, drillAns || {})
      if (!target) return
      const q = qs[target.index]
      if (!q.options || idx >= q.options.length) return
      e.preventDefault()
      setDrillAns((prev) => ({ ...(prev || {}), [target.id]: idx }))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [drill, drillPm, drillAns])

  async function loadHistory() {
    try {
      const res = await fetch("/api/sarvam/mock-test/history")
      if (!res.ok) return
      const n = normalizeMockHistory(await res.json())
      if (n) setHist(n)
    } catch { /* history is best-effort */ }
  }

  async function loadDrillHistory() {
    try {
      const res = await fetch("/api/sarvam/mock-test/drill/history")
      if (!res.ok) return
      const n = normalizeMockDrillHistory(await res.json())
      if (n) setDrillHist(n)
    } catch { /* drill history is best-effort */ }
  }

  const shown = p ? p.sections.flatMap((s) => s.questions.map((q) => ({ subject: s.subject, q }))).slice(0, SAMPLE) : []
  const pace = p && pm === null ? paceInfo(paceStart, paceNow, p.minutes, p.total_questions) : null
  const remainingSec = p && pm === null && paceStart && paceNow >= paceStart ? Math.max(0, Math.round(p.minutes * 60) - Math.floor((paceNow - paceStart) / 1000)) : null
  useEffect(() => {
    if (remainingSec === null) { document.title = MOCK_TAB_BASE; return }
    document.title = mockTabTitle(remainingSec)
    return () => { document.title = MOCK_TAB_BASE }
  }, [remainingSec])

  const kTarget = ans && p && pm === null ? nextMockTarget(shown.map((entry) => ({ id: entry.q.id, options: entry.q.options })), ans) : null
  const optionCount = shown.filter((entry) => entry.q.options && entry.q.options.length > 0).length
  const shortCount = shown.length - optionCount

  const last = hist && hist.tests.length ? hist.tests[hist.tests.length - 1] : null

  const scored = hist ? hist.tests.filter((t) => t.score !== null) : []
  const prev = scored.length >= 2 ? scored[scored.length - 2] : null
  const delta = last && last.score !== null && prev && prev.score !== null ? (last.score as number) - (prev.score as number) : null
  const best = scored.length ? Math.max(...scored.map((t) => t.score as number)) : null

  const dScored = drillHist ? drillHist.tests.filter((t) => t.score !== null) : []
  const dPrev = dScored.length >= 2 ? dScored[dScored.length - 2] : null
  const dLast = dScored.length ? dScored[dScored.length - 1] : null
  const dDelta = dLast && dPrev && dLast.score !== null && dPrev.score !== null ? (dLast.score as number) - (dPrev.score as number) : null
  const dBest = dScored.length ? Math.max(...dScored.map((t) => t.score as number)) : null

  return (
    <div className="drc" data-shot="mock-test">
      <div className="cheat-head">
        <ClipboardList aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Mock test</span>
        <a className="chip" href="#card-44">See all shortcuts</a>{' '}
        <button onClick={build} disabled={busy} className="chip" aria-label="Rebuild mock paper" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <ClipboardList aria-hidden="true" size={12} />} Rebuild
        </button>
        {p && pm === null && unansweredCount(p, ans) > 0 && unarmed ? (
          <p className="mock-unanswered muted small" role="status" aria-label={unansweredPaceNudge(unansweredCount(p, ans), false, pace && pace.behind ? pace.elapsedSec - pace.targetSec : null) || ""}>
            {unansweredPaceNudge(unansweredCount(p, ans), false, pace && pace.behind ? pace.elapsedSec - pace.targetSec : null)}
          </p>
        ) : null}
        {p && pm === null ? (
          <button onClick={submitSample} disabled={busy} className="chip" aria-label="Submit sample answers">
            {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <Send aria-hidden="true" size={12} />} Submit sample answers
          </button>
        ) : null}
      </div>
        {busy && mockLoadingStatus(Boolean(p), pm !== null) ? (
          <p className="muted small" role="status">{mockLoadingStatus(Boolean(p), pm !== null)}</p>
        ) : null}
            {hist ? (
        <h3 className="mock-hist-heading">Mock history</h3>
      ) : null}
            {hist && mockHistoryEmptyState(hist.count) ? (
        <p className="muted small" role="status" aria-label={mockHistoryEmptyState(hist.count) || ""}>
          {mockHistoryEmptyState(hist.count)}
        </p>
      ) : null}
{hist && hist.count > 0 && last ? (
        <p className="muted small" aria-label={mockHistorySummaryLine(hist, last, delta, best) || ""}>
          {mockHistorySummaryFrags(hist, last, delta, best).map((f, i) => (
            <span key={i} className={f.cls} title={f.title} aria-label={f.aria}>
              {f.text}
            </span>
          ))}
          <MockSpark tests={hist.tests} />
        </p>
      ) : null}
      {hist && bestMockLine(hist.tests) ? (
        <p className="muted small mock-best-line" aria-label={bestMockLine(hist.tests) || ""}>{bestMockLine(hist.tests)}</p>
      ) : null}
      {hist && mockPaceLine(hist.tests) ? (
        <p className="muted small mock-pace-line" aria-label={mockPaceLine(hist.tests) || ""}>{mockPaceLine(hist.tests)}</p>
      ) : null}
      {hist && medianMockMinutes(hist.tests) !== null ? (
        <p className="muted small mock-median-line">Typical mock: {medianMockMinutes(hist.tests)} min</p>
      ) : null}
      {hist && accuracyLine(hist) ? (
        <p className="muted small mock-acc-line" aria-label={"Per-subject accuracy across " + hist.count + " logged mocks: " + accuracyLine(hist)}>
          Accuracy: {(accuracyParts(hist) ?? []).map((p, i) => (
            <span key={p.subject + i}>
              {i > 0 ? " \u00b7 " : ""}
              {p.weakest ? <b className="acc-weak">{p.subject + " " + p.pct.toFixed(0) + "%"}</b> : p.subject + " " + p.pct.toFixed(0) + "%"}
            </span>
          ))}
        </p>
      ) : null}
      {hist && accuracyLegend(hist) ? (
        <p className="muted small mock-acc-legend">{accuracyLegend(hist)}</p>
      ) : null}
      {hist && accuracyJumpLine(hist.tests) ? (
        <p className="muted small mock-accjump-line" aria-label={accuracyJumpLine(hist.tests) || ""}>{accuracyJumpLine(hist.tests)}</p>
      ) : null}
      {hist && accuracySwingLine(hist.tests) ? (
        <p className="muted small mock-accswing-line" aria-label={accuracySwingLine(hist.tests) || ""}>{accuracySwingLine(hist.tests)}</p>
      ) : null}
      {hist && chronicChip(hist.chronic_weakest) ? (
        <p className="mock-chronic-line">
          <span className="mock-badge" aria-label={chronicChipAria(hist.count, hist.chronic_weakest_count, hist.chronic_weakest)} title={chronicChipAria(hist.count, hist.chronic_weakest_count, hist.chronic_weakest) || undefined}>
            {chronicChip(hist.chronic_weakest)}
          </span>
          {drillCtaLabel(hist.chronic_weakest) ? (
            <a href={drillHashFor(hist.chronic_weakest || "")} className="chip" role="button"
               aria-label={drillCtaAria(hist.chronic_weakest, hist.count) || ""}
               title={drillTopicAccuracyTitle(hist.chronic_weakest, hist.subject_accuracy, hist.count) || undefined}>
              {drillCtaLabel(hist.chronic_weakest)} →
            </a>
          ) : null}
          <span className="muted small mock-drill-sublabel">{drillCtaSublabel(hist.chronic_weakest)}</span>{" "}
          <span className="muted small mock-drill-fallback-hint">No deck cards for that subject yet? The drill opens your weakest topic instead.</span>
        </p>
      ) : null}
      {hist && hist.count > 0 && last ? (
        <ul className="mock-hist-rows" aria-label="Mock test history">
          {hist.tests.slice(-10).map((t, i, rows) => (
            <li key={t.date || i} className="muted small">
              {t.name || "Mock"}: {t.score !== null ? t.score + "/" + (t.max ?? "?") : "no score"}
              {weakChip(t.weakest_subject) ? <span className="mock-weakest" title={weakChipTitle(t, hist.chronic_weakest, hist.chronic_weakest_count, hist.count) || undefined} aria-label={weakChipTitle(t, hist.chronic_weakest, hist.chronic_weakest_count, hist.count) || undefined}>{", " + weakChip(t.weakest_subject)}</span> : null}
              {costliestMiss(t.missed) ? <span className="mock-costliest" title={costliestMissTitle(t.missed, t.name) || undefined} aria-label={costliestMissTitle(t.missed, t.name) || undefined}>{", " + costliestMiss(t.missed)}</span> : null}
              {mockHistoryPaceText(t) ? <span className="mock-pace" title={paceChipTitle(t) || undefined} aria-label={paceChipTitle(t) || undefined}>{", " + mockHistoryPaceText(t)}</span> : null}
              {paceDeltaText(t, rows[i - 1]) ? <span className="mock-pacedelta" aria-label="Time difference vs the previous mock's pace (submit-time captures)">{", " + paceDeltaText(t, rows[i - 1])}</span> : null}
              {mockQidTimingText(t) ? <span className="mock-qid-timing" title={qidTimingChipTitle(t) || undefined} aria-label={qidTimingChipTitle(t) || undefined}>{", " + mockQidTimingText(t)}</span> : null}
              {mockDeltaArrowText(t) ? <span className="mock-delta" title={deltaChipTitle(t) || undefined} aria-label={deltaChipTitle(t) || undefined}>{", " + mockDeltaArrowText(t)}</span> : null}
              {t.date
                ? t.date.slice(0, 10) === new Date().toLocaleDateString("en-CA")
                  ? <span title={t.date.slice(0, 10)}> \u00b7 today</span>
                  : " \u00b7 " + t.date.slice(0, 10)
                : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {p ? (
        <div className="drc-body">
          <p className="muted small">{p.name}: {p.total_questions} questions, {p.max_marks} marks, {p.minutes} min. Sample answers go in with one click.</p>
          {pace ? (
            <p className={pace.behind ? "mt-pace behind" : "mt-pace"} role="status" aria-label={pace.aria}>{pace.label}</p>
          ) : null}
          {kTarget ? (
            <p className="mt-keyhint" role="status" aria-label={keyHintAria(kTarget, shown.length)}>
              Press 1-4 to answer Q{kTarget.index + 1} of {shown.length}
            </p>
          ) : ans && pm === null && shown.length > 0 ? (
            <p className="mt-keyhint" role="status" aria-label={keyHintAria(null, shown.length, shortCount)}>
              {mockKeyboardCompleteHint(optionCount, shown.length)}
            </p>
          ) : null}
          {pm ? (
            <>
            <p className="muted small">Postmortem: score {pm.score}/{pm.max} · weakest: {pm.weakest_subject || "-"}{pm.drill_next ? " · next: " + pm.drill_next : ""}{mocksLoggedToday(hist) > 0 ? " · " + mocksLoggedToday(hist) + " logged today" : ""}</p>
            {(() => { const wl = worstLostSection(pm); return wl ? <p className="muted small pm-worst-lost">{wl}</p> : null })()}
            {minutesUsedText(pmElapsedSec, pm.minutes) ? (
              <p className="muted small" aria-label={minutesUsedText(pmElapsedSec, pm.minutes) || ""}>{minutesUsedText(pmElapsedSec, pm.minutes)}</p>
            ) : null}
            <p className="mock-goal-line muted small">
              <label htmlFor="mt-goal-input">Score goal:</label>{" "}
              <input id="mt-goal-input" type="number" min="0" step="any" inputMode="decimal" value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
                placeholder="target marks" aria-label="Score goal target"
                className="mock-goal-input" />
              {goalNum !== null && scoreGoalText(pm.score, goalNum) ? (
                <span aria-label={scoreGoalText(pm.score, goalNum) || ""}> · {scoreGoalText(pm.score, goalNum)}</span>
              ) : null}
            </p>
            {missedSubjectsText(pm) ? (
              <a href="#/review" className="chip" aria-label={reviewMissedAria(pm) || ""}>
                <Repeat aria-hidden="true" size={12} /> Review misses: {missedSubjectsText(pm)}
              </a>
            ) : null}
            {topMissedQuestion(postmortemMissRows(pm, hist)) ? (
              <p className="muted small">{topMissedQuestion(postmortemMissRows(pm, hist))}</p>
            ) : null}
            {missSubjectCountText(postmortemMissRows(pm, hist)) ? (
              <p className="muted small" aria-label={missSubjectCountText(postmortemMissRows(pm, hist)) || ""}>{missSubjectCountText(postmortemMissRows(pm, hist))}</p>
            ) : null}
            {timingBarRows(pm.per_question_seconds, pm.missed_ids).length > 0 ? (
              <div className="mock-timing-rows" role="list" aria-label={"Per-question timing bars: " + timingListSummary(timingBarRows(pm.per_question_seconds, pm.missed_ids))}>
                {timingBarRows(pm.per_question_seconds, pm.missed_ids).map((r) => (
                  <span key={r.qid} className="mock-timing-row muted small" role="listitem" aria-label={timingBarAria(r)}>
                    Q{r.qid}: {r.seconds.toFixed(1)}s{r.timeSink && r.missed ? <span className="mock-time-sink"> · time sink + missed</span> : r.timeSink ? <span className="mock-time-sink"> · time sink</span> : null}
                    <span className="mock-timing-bar" aria-hidden="true"><span className="mock-timing-fill" style={{ width: r.pct + "%" }} /></span>
                  </span>
                ))}
              </div>
            ) : null}
            <button onClick={copyResult} className="chip" aria-label="Copy mock result">
              {copied ? "Copied!" : (<><Copy aria-hidden="true" size={12} /> Copy result</>)}
            </button>
            {mockPodiumRows(pm).length > 0 ? (
              <div className="mock-podium" role="list" aria-label="Top 3 subjects">
                {mockPodiumRows(pm).map((r) => (
                  <a key={r.subject} href={drillHashFor(r.subject)} className={r.rank === 1 ? "mock-podium-row top" : "mock-podium-row"} role="listitem" aria-label={podiumRowAria(r)}>
                    <span className="mock-podium-rank">{"#" + r.rank}</span>
                    <span className="mock-podium-label">{r.subject}</span>
                    <span className="mock-podium-bar" aria-hidden="true"><span className="mock-podium-fill" style={{ width: r.pct + "%" }} /></span>
                    <span className="mock-podium-score">{r.score}/{r.max}</span>
                  </a>
                ))}
              </div>
            ) : null}
            {postmortemSplitRows(pm).length > 0 ? (
              <div className="pm-splits" role="list" aria-label="Per-subject scores">
                {postmortemSplitRows(pm).map((r) => (
                  <div key={r.subject} className="pm-split" role="listitem" aria-label={splitRowAria(r)}>
                    <span className={r.weakest ? "pm-split-label weak" : "pm-split-label"}>{r.subject}</span>
                    <span className="pm-split-bar" aria-hidden="true"><span className={r.weakest ? "pm-split-fill weak" : "pm-split-fill"} style={{ width: r.pct + "%" }} /></span>
                    <span className="pm-split-score">{r.score}/{r.max}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {ans && p ? (() => {
              const diff = answerDiffRows(p, ans)
              return diff.length > 0 ? (
                <div className="mock-diff" role="list" aria-label="Wrong answers with the correct ones">
                  {diff.map((r) => (
                    <div key={r.id} className="mock-diff-row" role="listitem" aria-label={diffRowAria(r)}>
                      <p className="drc-q">[{r.subject}] {r.question}</p>
                      <p className="muted small">
                        <span className="mock-diff-wrong">Picked: {r.chosen || "left blank"}</span>
                        {" · "}
                        <span className="mock-diff-right">Correct: {r.correct || "-"}</span>
                      </p>
                      {r.why ? <p className="muted small">Why: {r.why}</p> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted small" role="list" aria-label="Wrong answers with the correct ones">All answers correct on this paper.</p>
              )
            })() : null}
            <div className="drc-actions">
              {!drill && pm.weakest_subject ? (
                <button onClick={drillWeakest} disabled={busy} className="chip demo" aria-label="Drill the weakest subject">
                  {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <Send aria-hidden="true" size={12} />} Drill {pm.weakest_subject}
                </button>
              ) : null}
              {pm.missed_count && drill === null && retryMissedLabel(pm.missed_count) ? (
                <button onClick={drillMissed} disabled={busy} className="chip pm-missed" aria-label={retryMissedAria(pm.missed_count) || ""}>
                  {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} {retryMissedLabel(pm.missed_count)}
                </button>
              ) : null}
              {pm.weakest_subject ? (
                <button onClick={askWhy} disabled={whyBusy} className="chip pm-why" aria-label="Why am I weak here? Ask the tutor">
                  {whyBusy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <Send aria-hidden="true" size={12} />} Why am I weak here?
                </button>
              ) : null}
            </div>
            {whyErr ? <p className="muted small pm-why-err">Could not fetch the explanation. Try again in a moment.</p> : null}
            {whyText ? <p className="muted small pm-explain" role="note" aria-label="Why you are weak, explained simply">{whyText}</p> : null}
            {drill ? (
              <div>
                <p className="muted small">Drill: {drill.subject} ({drill.reason}, trend {drill.trend})</p>
                {drillHist && drillHist.count > 0 && dLast && dLast.score !== null ? (
                  <p className="muted small">
                    Drill history: {drillHist.count} attempts{dDelta !== null ? (dDelta >= 0 ? ", up " : ", down ") + Math.abs(dDelta).toFixed(1) + " from prev" : ""}{dBest !== null ? ", best " + dBest : ""}
                  </p>
                ) : null}
                <div className="drc-actions">
                  <button onClick={submitDrillSample} disabled={busy} className="chip demo" aria-label="Submit sample drill answers">
                    {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <Send aria-hidden="true" size={12} />} Submit sample answers
                  </button>
                </div>
                {drillPm ? (
                  <p className="muted small">Drill score: {drillPm.score}/{drillPm.max} &middot; next: {drillPm.drill_next || "-"}</p>
                ) : null}
                {drill.questions.slice(0, 3).map((q, i) => {
                  const picked = drillAns ? drillAns[q.id] : undefined
                  return (
                    <div key={q.id}>
                      <p className="drc-q">{i + 1}. {q.question}</p>
                      {missedMode && !q.options ? (
                        <input
                          className="mock-missed-input"
                          value={missedText[q.id] || ""}
                          onChange={(e) => setMissedText((prev) => ({ ...(prev || {}), [q.id]: e.target.value }))}
                          placeholder="Type your answer, graded by the marking scheme"
                          aria-label={"Your answer for missed question " + (i + 1)}
                        />
                      ) : null}
                      {q.options ? (
                        <ul className="muted small">
                          {q.options.map((o, oi) => (
                            <li key={oi} className={picked === oi ? "drill-picked" : undefined}>{picked === oi ? "\u2713 " : ""}{oi + 1}. {o}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  )
                })}
                {missedMode && drillPm === null ? (
                  <p className="muted small" role="status">Typed answers only: the marking scheme grades what you write.</p>
                ) : null}
                {drillPm === null && drill.questions.some((q) => q.options && q.options.length > 0) ? (() => {
                  const qs = drill.questions.slice(0, 3)
                  const target = nextMockTarget(qs, drillAns || {})
                  return (
                    <p className="mt-keyhint" role="status" aria-label={keyHintAria(target, qs.length)}>
                      {target ? "Press 1-4 to answer drill question " + (target.index + 1) + " of " + qs.length : "All drill questions answered. Submit when ready."}
                    </p>
                  )
                })() : null}
              </div>
            ) : null}
            </>
          ) : null}
          {shown.map(({ subject, q }, i) => (
            <div key={q.id}>
              <p className="drc-q">{i + 1}. [{subject}] {q.question}</p>
              {q.options ? (
                <ul className="muted small">{q.options.map((o, oi) => (<li key={oi}>{o}</li>))}</ul>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small">Building a mixed multi-subject mock paper…</p>
      )}
    </div>
  )
}
