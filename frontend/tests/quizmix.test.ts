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
