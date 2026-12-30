import { describe, expect, it } from "vitest"
import {
  minutesUsedText,
  mockResultText,
  slowestQuestionText,
  subjectAccuracyLine,
} from "./SarvamMockTest"

describe("mockResultText", () => {
  it("keeps the legacy output when optional args are absent", () => {
    expect(mockResultText(6, 10, "chemistry", "revisit ch3")).toBe(
      "Mock result: 6/10 (60%). Weakest: chemistry. Next: revisit ch3",
    )
  })

  it("adds an accuracy line from per_subject", () => {
    const out = mockResultText(9, 10, "maths", "revisit ch5", {
      maths: { score: 5, max: 5 },
      physics: { score: 4, max: 5 },
    })
    expect(out).toContain("Accuracy: maths 5/5, physics 4/5")
    expect(out.indexOf("Weakest")).toBeLessThan(out.indexOf("Accuracy"))
    expect(out.indexOf("Accuracy")).toBeLessThan(out.indexOf("Next"))
  })

  it("adds a slowest line that matches timingBarRows", () => {
    const out = mockResultText(7, 10, "history", "", null, { "3": 72, "1": 12, "2": 14 })
    expect(out).toContain("Slowest: Q3 (72s)")
  })

  it("omits both lines when the data is empty", () => {
    expect(mockResultText(0, 10, "", "", {}, {})).toBe("Mock result: 0/10 (0%)")
  })
})

describe("subjectAccuracyLine", () => {
  it("is null for empty or missing data", () => {
    expect(subjectAccuracyLine(null)).toBe(null)
    expect(subjectAccuracyLine({})).toBe(null)
  })

  it("skips rows with no max and sorts subjects", () => {
    const out = subjectAccuracyLine({
      chemistry: { score: 1, max: 0 },
      maths: { score: 5, max: 5 },
    })
    expect(out).toBe("maths 5/5")
  })
})

describe("slowestQuestionText", () => {
  it("is null with no rows", () => {
    expect(slowestQuestionText(null)).toBe(null)
    expect(slowestQuestionText({})).toBe(null)
  })

  it("names the slowest question", () => {
    expect(slowestQuestionText({ "1": 5, "2": 30 })).toBe("Q2 (30s)")
  })
})

describe("minutesUsedText", () => {
  it("is null without elapsed or budget data", () => {
    expect(minutesUsedText(null, 45)).toBe(null)
    expect(minutesUsedText(0, 45)).toBe(null)
    expect(minutesUsedText(480, 0)).toBe(null)
  })

  it("formats the finished-in line", () => {
    expect(minutesUsedText(480, 12)).toBe("finished in 8 of 12 min")
  })

  it("rounds sub-minute usage up to at least 1", () => {
    expect(minutesUsedText(20, 45)).toBe("finished in 1 of 45 min")
  })
})
