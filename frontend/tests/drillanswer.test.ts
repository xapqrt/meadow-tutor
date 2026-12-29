import { describe, expect, it } from "vitest"
import { drillSubmittedAnswers, nextMockTarget } from "../src/SarvamMockTest"

// Card 95: the drill answers actually sent - picks override the sample default.
describe("drillSubmittedAnswers", () => {
  const qs = [
    { id: "a", answer_index: 0 as number | null },
    { id: "b", answer_index: null as number | null },
    { id: "c", answer_index: 2 as number | null },
  ]
  it("falls back to the one-click sample when nothing was picked", () => {
    expect(drillSubmittedAnswers(qs, null)).toEqual({ a: 0, c: 0 })
    expect(drillSubmittedAnswers(qs, {})).toEqual({ a: 0, c: 0 })
  })
  it("counts the picks and ignores non-answerable questions", () => {
    expect(drillSubmittedAnswers(qs, { a: 2, b: 1 })).toEqual({ a: 2, c: 0 })
  })
})

describe("drill keyboard target", () => {
  const qs = [
    { id: "d1", options: ["A", "B"] },
    { id: "d2", options: ["A", "B", "C"] },
  ]
  it("walks the first unanswered drill question in order", () => {
    expect(nextMockTarget(qs, {})).toEqual({ id: "d1", index: 0 })
    expect(nextMockTarget(qs, { d1: 1 })).toEqual({ id: "d2", index: 1 })
    expect(nextMockTarget(qs, { d1: 1, d2: 0 })).toBeNull()
  })
})
