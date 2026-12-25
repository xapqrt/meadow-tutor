import { describe, expect, it } from "vitest"
import { normalizeSpeed } from "../src/SarvamSpeedRound"

// The speed-round adapter: mock and live Sarvam replies flow through this same
// path, so junk shapes must degrade to null, never a crash.
const good = {
  topic: "Thermodynamics",
  questions: [
    { id: "q1", question: "What does the first law state?", options: ["A", "B"], answer_index: 0, why: "energy conservation" },
  ],
}

describe("normalizeSpeed", () => {
  it("maps a good shape and keeps optional why", () => {
    const n = normalizeSpeed(good)
    expect(n).toEqual({ topic: "Thermodynamics", questions: [{ id: "q1", question: good.questions[0].question, options: ["A", "B"], answer_index: 0, why: "energy conservation" }] })
    expect(normalizeSpeed({ topic: "T", questions: [{ question: "q", options: ["A"], answer_index: 0 }] })!.questions[0].why).toBeUndefined()
  })

  it("rejects junk shapes", () => {
    expect(normalizeSpeed(null)).toBe(null)
    expect(normalizeSpeed({})).toBe(null)
    expect(normalizeSpeed({ topic: "T", questions: "no" })).toBe(null)
    expect(normalizeSpeed({ topic: "T", questions: [] })).toBe(null)
    expect(normalizeSpeed({ topic: "T", questions: [{ question: "q", options: ["A"], answer_index: 5 }] })).toBe(null)
  })
})
