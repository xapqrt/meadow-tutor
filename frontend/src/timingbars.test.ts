import { describe, expect, it } from "vitest"
import { timingBarRows, timingBarAria, medianSeconds } from "./SarvamMockTest"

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

describe("time-sink tags", () => {
  it("flags questions taking over twice the median", () => {
    const rows = timingBarRows({ "1": 10, "2": 11, "3": 12, "4": 60 })
    expect(rows.map((r) => r.timeSink === true)).toEqual([false, false, false, true])
    expect(timingBarAria(rows[3])).toContain(", a time sink")
  })
  it("leaves small sets and even spreads unflagged", () => {
    expect(timingBarRows({ "1": 10, "2": 20 }).every((r) => !r.timeSink)).toBe(true)
    expect(timingBarRows({ "1": 10, "2": 11, "3": 12 }).every((r) => !r.timeSink)).toBe(true)
  })
  it("medians odd and even sets", () => {
    expect(medianSeconds([{ seconds: 3 }, { seconds: 1 }, { seconds: 2 }])).toBe(2)
    expect(medianSeconds([{ seconds: 1 }, { seconds: 3 }])).toBe(2)
  })
  it("marks slow-and-wrong bars when missed ids are passed", () => {
    const rows = timingBarRows({ "1": 10, "2": 11, "3": 12, "4": 60 }, ["4"])
    expect(rows[3].timeSink).toBe(true)
    expect(rows[3].missed).toBe(true)
    expect(timingBarAria(rows[3])).toContain(", a time sink you missed")
    expect(rows[0].missed).toBeUndefined()
    expect(timingBarAria(rows[0])).not.toContain("missed")
  })
  it("missed-but-fast and slow-but-right stay unflagged", () => {
    const rows = timingBarRows({ "1": 10, "2": 11, "3": 12, "4": 60 }, ["1", "3"])
    expect(rows.filter((r) => r.timeSink && r.missed)).toEqual([])
    expect(timingBarRows({ "1": 10, "2": 20 }, ["1"])[0].missed).toBe(true)
    expect(timingBarRows({ "1": 10, "2": 20 }).every((r) => !r.missed)).toBe(true)
  })
})
