import { describe, expect, it } from "vitest"
import { timingBarRows, timingBarAria } from "./SarvamMockTest"

describe("timingBarRows", () => {
  it("renders nothing without data", () => {
    expect(timingBarRows(null)).toEqual([])
    expect(timingBarRows({})).toEqual([])
  })
  it("sorts by question id and scales to the slowest question", () => {
    const rows = timingBarRows({ "2": 40, "1": 10 })
    expect(rows.map((r) => r.qid)).toEqual(["1", "2"])
    expect(rows[1].pct).toBe(100)
    expect(rows[0].pct).toBe(25)
  })
  it("drops non-numeric values", () => {
    expect(timingBarRows({ "1": 5, "2": "x" } as unknown as Record<string, number>).map((r) => r.qid)).toEqual(["1"])
  })
  it("names seconds in the aria line", () => {
    expect(timingBarAria({ qid: "3", seconds: 12.5, pct: 60 })).toContain("12.5 seconds")
  })
})
