import { describe, it, expect } from "vitest"
import { costliestMiss, normalizeMockHistory } from "./SarvamMockTest"

describe("costliestMiss (queue row: weakest-question tag in history rows)", () => {
  it("names the missed question with the lowest marks", () => {
    expect(costliestMiss([
      { id: "1", subject: "physics", question: "A body in equilibrium has zero net force.", marks: 4 },
      { id: "2", subject: "chemistry", question: "Oxidation state of Cr in K2Cr2O7 is", marks: 0 },
    ])).toBe("costliest miss: Oxidation state of Cr in K2Cr2O7 is (chemistry)")
  })
  it("tie-breaks to the first logged miss", () => {
    expect(costliestMiss([
      { id: "1", subject: "maths", question: "first", marks: 0 },
      { id: "2", subject: "maths", question: "second", marks: 0 },
    ])).toBe("costliest miss: first (maths)")
  })
  it("renders nothing when the row has no misses", () => {
    expect(costliestMiss([])).toBe(null)
    expect(costliestMiss(undefined)).toBe(null)
  })
  it("truncates long question text and handles unknown marks", () => {
    const long = "A".repeat(80)
    expect(costliestMiss([{ id: "3", subject: "", question: long, marks: null }])).toBe("costliest miss: " + "A".repeat(57) + "...")
  })
})

describe("normalizeMockHistory carries missed rows with marks", () => {
  it("normalizes missed question rows from the history payload", () => {
    const h = normalizeMockHistory({ count: 1, trend: "flat", tests: [{ name: "JEE Mock Test", score: 8, max: 24, weakest_subject: "chemistry", delta_vs_prev: null, date: "2026-12-30", missed: [{ id: "7", subject: "chemistry", question: "Why is...", marks: 0 }, 42] }] })
    expect(h?.tests[0].missed).toEqual([{ id: "7", subject: "chemistry", question: "Why is...", marks: 0 }])
  })
  it("defaults missed to an empty array when absent", () => {
    const h = normalizeMockHistory({ count: 1, trend: "flat", tests: [{ name: "x", score: 1, max: 4, weakest_subject: null, delta_vs_prev: null, date: null }] })
    expect(h?.tests[0].missed).toEqual([])
  })
})
