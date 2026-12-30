import { describe, it, expect } from "vitest"
import { mockResultText } from "./SarvamMockTest"

describe("mockResultText pace line (queue row: share text gains the minutes-used tag)", () => {
  it("appends the finished-in line when both elapsed and budget are present", () => {
    const text = mockResultText(12, 24, "chemistry", "next", null, null, null, 600, 45)
    expect(text).toBe("Mock result: 12/24 (50%). Weakest: chemistry. Next: next. finished in 10 of 45 min")
  })
  it("leaves the text unchanged without an elapsed time", () => {
    const withPace = mockResultText(12, 24, "chemistry", "next", null, null, null, 600, 45)
    const without = mockResultText(12, 24, "chemistry", "next")
    expect(without).not.toContain("finished in")
    expect(without.split(". ").length).toBe(withPace.split(". ").length - 1)
  })
  it("ignores a zero or non-finite elapsed time", () => {
    expect(mockResultText(12, 24, "", "", null, null, null, 0, 45)).not.toContain("finished in")
    expect(mockResultText(12, 24, "", "", null, null, null, Number.NaN, 45)).not.toContain("finished in")
  })
  it("ignores a zero or non-finite budget", () => {
    expect(mockResultText(12, 24, "", "", null, null, null, 600, 0)).not.toContain("finished in")
    expect(mockResultText(12, 24, "", "", null, null, null, 600, Number.NaN)).not.toContain("finished in")
  })
})
