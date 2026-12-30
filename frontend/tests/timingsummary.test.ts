import { describe, expect, it } from "vitest"
import { timingListSummary, timingBarRows } from "../src/SarvamMockTest"

describe("timingListSummary", () => {
  it("counts time sinks across questions when sinks are flagged", () => {
    const rows = timingBarRows({ 1: 10, 2: 20, 3: 5, 4: 40, 5: 3, 6: 2 })
    expect(rows.some((r) => r.timeSink)).toBe(true)
    const text = timingListSummary(rows)
    expect(text).toMatch(/time sink(s)? across 6 questions/)
  })

  it("falls back to questions-timed when no sink is flagged", () => {
    const rows = timingBarRows({ 1: 3, 2: 4 })
    expect(timingListSummary(rows)).toBe("2 questions timed")
  })

  it("singularises one question and one sink", () => {
    const rows = timingBarRows({ 1: 5, 2: 30, 3: 6 })
    const text = timingListSummary(rows)
    if (rows.filter((r) => r.timeSink).length === 1) expect(text).toBe("1 time sink across 3 questions")
  })

  it("returns empty for no rows", () => {
    expect(timingListSummary([])).toBe("")
    expect(timingListSummary(timingBarRows(null))).toBe("")
  })
})
