import { describe, it, expect } from "vitest"
import { postmortemMissRows, mockResultText, topMissedQuestion, type MTHistory, type MTMissedRow } from "./SarvamMockTest"

const rows: MTMissedRow[] = [
  { id: "q1", subject: "chemistry", question: "why is the sky blue during the day", marks: 2 },
  { id: "q2", subject: "physics", question: "derive the lens formula step by step", marks: 4 },
]

const hist: MTHistory = {
  tests: [
    { name: "Mock A", score: 12, max: 24, weakest_subject: "chemistry", delta_vs_prev: null, date: null, minutes: 30, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null, missed: rows, subject_acc: [] },
    { name: "Mock B", score: 10, max: 24, weakest_subject: "physics", delta_vs_prev: null, date: null, minutes: 30, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null, missed: [{ id: "q9", subject: "maths", question: "old row", marks: 1 }], subject_acc: [] },
  ],
  count: 2,
  chronic_weakest: null,
  chronic_weakest_count: null,
  trend: "",
  subject_accuracy: [],
}

describe("postmortemMissRows", () => {
  it("joins missed_ids to the overlapping history row and keeps pm order", () => {
    const got = postmortemMissRows({ missed_ids: ["q2", "q1"] }, hist)
    expect(got.map((r) => r.id)).toEqual(["q2", "q1"])
  })

  it("skips unmatched ids and stays blank without overlap", () => {
    expect(postmortemMissRows({ missed_ids: ["q1", "zz"] }, hist).map((r) => r.id)).toEqual(["q1"])
    expect(postmortemMissRows({ missed_ids: ["zz"] }, hist)).toEqual([])
  })

  it("stays blank without ids or history", () => {
    expect(postmortemMissRows(null, hist)).toEqual([])
    expect(postmortemMissRows({ missed_ids: ["q1"] }, null)).toEqual([])
  })
})

describe("mockResultText costliest-miss line", () => {
  it("joins the share text after the goal line", () => {
    const text = mockResultText(12, 24, "chemistry", "next: chemistry", { chemistry: { score: 3, max: 8 } }, null, null, null, null, rows)
    expect(text).toContain("costliest miss: why is the sky blue during the day (chemistry)")
    expect(text.indexOf("Goal:")).toBe(-1)
    expect(text.indexOf("Slowest:")).toBe(-1)
  })

  it("stays off the share without rows", () => {
    expect(mockResultText(12, 24, "chemistry", "")).not.toContain("costliest miss")
  })
})

describe("topMissedQuestion", () => {
  it("returns null on empty and null input", () => {
    expect(topMissedQuestion([])).toBeNull()
    expect(topMissedQuestion(null)).toBeNull()
    expect(topMissedQuestion(undefined)).toBeNull()
  })

  it("names the first missed row question with its subject", () => {
    expect(topMissedQuestion(rows)).toBe("Top miss: why is the sky blue during the day (chemistry)")
  })

  it("truncates long questions at 80 chars and skips blank questions", () => {
    const long: MTMissedRow = { id: "q3", subject: "maths", question: "x".repeat(120), marks: 1 }
    expect(topMissedQuestion([long])).toBe("Top miss: " + "x".repeat(77) + "... (maths)")
    expect(topMissedQuestion([{ id: "q4", subject: "bio", question: "   ", marks: 1 }])).toBeNull()
  })
})
