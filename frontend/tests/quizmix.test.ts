import { describe, expect, it } from "vitest"
import { normalizeQMix } from "../src/SarvamQuizMix"

describe("normalizeQMix", () => {
  it("accepts a well-formed mix where total matches the questions", () => {
    const m = normalizeQMix({
      questions: [
        { question: "q1", topic: "Optics" },
        { question: "q2", topic: "Chem", options: ["a", "b"], answer: "a" },
      ],
      total: 2,
    })
    expect(m && m.questions.length).toBe(2)
    expect(m && m.questions[1].options).toEqual(["a", "b"])
  })
  it("rejects a mix where total does not match", () => {
    expect(normalizeQMix({ questions: [{ question: "q1", topic: "A" }], total: 2 })).toBeNull()
  })
  it("accepts an empty mix", () => {
    expect(normalizeQMix({ questions: [], total: 0 })).not.toBeNull()
  })
})

describe("answer_index passthrough", () => {
  it("keeps answer_index so the boss mcq judge can score picks", () => {
    const n = normalizeQMix({ questions: [{ question: "q", topic: "Optics", options: ["A", "B", "C", "D"], answer_index: 3 }], total: 1 })
    expect(n).not.toBeNull()
    const q = n && n.questions[0]
    expect(q && q.answer_index).toBe(3)
    expect(q && q.options ? q.options[q.answer_index ?? -1] === "D" : false).toBe(true)
  })
})
