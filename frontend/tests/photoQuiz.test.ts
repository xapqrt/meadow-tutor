import { describe, expect, it } from "vitest"
import { normalizeQuiz } from "../src/SarvamPhotoQuiz"

// The photo-quiz adapter: the mock and the live Sarvam reply flow through this same path,
// so junk shapes must degrade to empty lists, never a crash.
describe("normalizeQuiz", () => {
  const mock = {
    notes_text: "Mock notes",
    quiz: { questions: [
      { id: "q1", type: "mcq", question: "Which?", options: ["A", "B"], answer_index: 1, why: "b is right" },
      { id: "q2", type: "short", question: "State the idea.", answer: "The idea." },
    ] },
  }

  it("maps mcq and short questions", () => {
    const n = normalizeQuiz(mock)
    expect(n.mcqs).toEqual([{ q: "Which?", options: ["A", "B"], answer: 1, explain: "b is right" }])
    expect(n.shorts).toEqual([{ q: "State the idea.", a: "The idea." }])
    expect(n.notesText).toBe("Mock notes")
  })

  it("survives junk shapes", () => {
    expect(normalizeQuiz(null).mcqs).toEqual([])
    expect(normalizeQuiz({}).shorts).toEqual([])
    expect(normalizeQuiz({ quiz: { questions: [null, "x", {}] } }).mcqs).toEqual([])
    expect(normalizeQuiz({ quiz: { questions: "nope" } }).shorts).toEqual([])
  })
})
