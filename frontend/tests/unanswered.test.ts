import { describe, expect, it } from "vitest"
import { unansweredCount, unansweredNudgeText, normalizeMockPaper } from "../src/SarvamMockTest"

// Card 92: the mock submit nudge - how many questions were left blank, and the
// one-line ask before a submit goes out with blanks in it.
describe("unansweredCount", () => {
  it("counts blanks across every section", () => {
    const paper = normalizeMockPaper({
      name: "T", minutes: 5, total_questions: 3, max_marks: 12,
      sections: [
        { subject: "Maths", questions: [{ id: "a", question: "Q1", options: ["A", "B"], answer_index: 0 }, { id: "b", question: "Q2", options: ["A", "B"], answer_index: null }] },
        { subject: "Physics", questions: [{ id: "c", question: "Q3", options: ["A", "B"], answer_index: 1 }] },
      ],
    })
    expect(paper).not.toBeNull()
    expect(unansweredCount(paper, { a: 0, c: 1 })).toBe(1)
    expect(unansweredCount(paper, {})).toBe(3)
    expect(unansweredCount(paper, null)).toBe(3)
    expect(unansweredCount(null, {})).toBe(0)
  })
})

describe("unansweredNudgeText", () => {
  it("asks once when blanks remain and stays quiet once armed", () => {
    expect(unansweredNudgeText(2, false)).toBe("2 questions left blank - click Submit again to send them blank")
    expect(unansweredNudgeText(1, false)).toBe("1 question left blank - click Submit again to send it blank")
    expect(unansweredNudgeText(0, false)).toBeNull()
    expect(unansweredNudgeText(3, true)).toBeNull()
  })
})
