import { describe, it, expect } from "vitest"
import { fastestQuestionText, mockResultText } from "./SarvamMockTest"

describe("fastestQuestionText", () => {
  it("names the quickest answered question", () => {
    expect(fastestQuestionText({ "3": 4.2, "7": 31 })).toBe("Q3 (4.2s)")
  })

  it("stays blank without timing rows or all-zero rows", () => {
    expect(fastestQuestionText(null)).toBeNull()
    expect(fastestQuestionText({})).toBeNull()
    expect(fastestQuestionText({ "1": 0 })).toBeNull()
  })
})

describe("mockResultText fastest line", () => {
  it("joins the share text after the slowest line", () => {
    const text = mockResultText(12, 24, "chemistry", "", { chemistry: { score: 3, max: 8 } }, { "3": 4.2, "7": 31 })
    expect(text).toContain("Fastest: Q3 (4.2s)")
    expect(text.indexOf("Slowest:")).toBeLessThan(text.indexOf("Fastest:"))
  })

  it("stays off the share when no timings exist", () => {
    expect(mockResultText(12, 24, "chemistry", "")).not.toContain("Fastest:")
  })
})
