import { describe, expect, it } from "vitest"
import { answerDiffRows, diffRowAria, normalizeMockPaper } from "../src/SarvamMockTest"

const paper = normalizeMockPaper({
  name: "T", minutes: 5, total_questions: 2, max_marks: 8,
  sections: [{ subject: "physics", questions: [
    { id: "a", question: "Q1", options: ["A", "B", "C", "D"], answer_index: 2, why: "seeded why" },
    { id: "b", question: "Q2", options: ["A", "B", "C", "D"], answer_index: 0 },
  ]}],
})

describe("answerDiffRows", () => {
  it("marks wrong answers with chosen vs correct and the why line", () => {
    const rows = answerDiffRows(paper, { a: 0, b: 0 })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: "a", subject: "physics", chosen: "A", correct: "C", why: "seeded why" })
    expect(diffRowAria(rows[0])).toContain("correct is C")
  })
  it("returns no rows when every answer is correct", () => {
    expect(answerDiffRows(paper, { a: 2, b: 0 })).toHaveLength(0)
  })
  it("treats a blank answer as a wrong row without chosen text", () => {
    const rows = answerDiffRows(paper, {})
    expect(rows).toHaveLength(2)
    expect(rows[0].chosen).toBeNull()
    expect(diffRowAria(rows[0])).toContain("left blank")
  })
  it("returns no rows without a paper or answers", () => {
    expect(answerDiffRows(null, {})).toHaveLength(0)
    expect(answerDiffRows(paper, null)).toHaveLength(0)
  })
})
