import { describe, it, expect } from "vitest"
import { mockResultText } from "./SarvamMockTest"

describe("mockResultText goal line (queue row: share text gains the score-goal line)", () => {
  it("appends the gap when a goal is set", () => {
    const text = mockResultText(12, 24, "chemistry", "weakest subject first: chemistry", null, null, 20)
    expect(text).toBe("Mock result: 12/24 (50%). Weakest: chemistry. Next: weakest subject first: chemistry. Goal: 8 points to goal")
  })
  it("says goal hit at the target", () => {
    const text = mockResultText(20, 24, "", "", null, null, 20)
    expect(text).toContain(". Goal: goal hit")
  })
  it("leaves the text unchanged without a goal", () => {
    const withGoal = mockResultText(12, 24, "chemistry", "next", null, null, 20)
    const without = mockResultText(12, 24, "chemistry", "next")
    expect(without).not.toContain("Goal:")
    expect(without).toBe(mockResultText(12, 24, "chemistry", "next", null, null, null))
    expect(without.split(". ").length).toBe(withGoal.split(". ").length - 1)
  })
  it("ignores a zero or non-finite goal", () => {
    expect(mockResultText(12, 24, "", "", null, null, 0)).not.toContain("Goal:")
    expect(mockResultText(12, 24, "", "", null, null, Number.NaN)).not.toContain("Goal:")
  })
})
