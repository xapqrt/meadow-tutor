import { describe, expect, it } from "vitest"
import { normalizeExamBank, normalizeExamResult } from "../src/SarvamExam"

describe("exam adapters", () => {
  it("keeps only answerable mcqs from the bank", () => {
    const qs = normalizeExamBank({
      questions: [
        { id: "q1", question: "Which holds?", options: ["A", "B"], answer_index: 1 },
        { id: "q2", question: "short one", answer: "text" },
        { id: "q3", question: "single option", options: ["A"] },
        { id: "", question: "no id", options: ["A", "B"] },
        "junk",
      ],
    })
    expect(qs.map((q) => q.id)).toEqual(["q1"])
    expect(qs[0].options).toEqual(["A", "B"])
  })

  it("rejects junk results and keeps the real shape", () => {
    expect(normalizeExamResult({ score: "2", of: 5 })).toBeNull()
    expect(normalizeExamResult(null)).toBeNull()
    const r = normalizeExamResult({
      name: "x", score: 2, of: 5, seconds_used: 1,
      detail: [{ id: "q1", given: 1, right: true }, { id: "q2", given: null, right: false }, "junk"],
    })
    expect(r?.score).toBe(2)
    expect(r?.of).toBe(5)
    expect(r?.detail).toEqual([{ id: "q1", right: true }, { id: "q2", right: false }])
  })
})
