import { describe, expect, it } from "vitest"
import { normalizeQuestionBank } from "../src/SarvamQuestionBank"

describe("normalizeQuestionBank", () => {
  it("keeps mcq and short questions and drops junk", () => {
    const n = normalizeQuestionBank({
      topic: "Thermodynamics",
      questions: [
        { id: "q1", type: "mcq", question: "Which option follows from the note?", options: ["A", "B", "C", "D"], answer_index: 3, why: "per note" },
        { id: "q2", type: "short", question: "State the key idea in one line.", answer: "The key idea, per the note." },
        { question: "options not an array", options: "nope", answer_index: 0 },
        { question: "answer out of range", options: ["A"], answer_index: 5 },
        null,
      ],
    })
    expect(n).not.toBeNull()
    expect(n!.questions).toHaveLength(2)
    expect(n!.questions[0].kind).toBe("mcq")
    expect(n!.questions[1].kind).toBe("short")
    expect((n!.questions[0] as { options: string[] }).options).toHaveLength(4)
  })

  it("rejects empty and malformed banks", () => {
    expect(normalizeQuestionBank({ topic: "x", questions: [] })).toBeNull()
    expect(normalizeQuestionBank(null)).toBeNull()
    expect(normalizeQuestionBank({ topic: "x" })).toBeNull()
    expect(normalizeQuestionBank({ topic: "x", questions: ["junk"] })).toBeNull()
  })
})
