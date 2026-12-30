import { describe, it, expect } from "vitest"
import { mockDeltaArrowText } from "./SarvamMockTest"

describe("mockDeltaArrowText", () => {
  it("shows + when the score went up", () => {
    expect(mockDeltaArrowText({ delta_vs_prev: 1.5 })).toBe("+1.5 vs prev")
  })

  it("shows - when it went down", () => {
    expect(mockDeltaArrowText({ delta_vs_prev: -2 })).toBe("-2.0 vs prev")
  })

  it("reads a dead-even zero as no change, not a fake +/-", () => {
    expect(mockDeltaArrowText({ delta_vs_prev: 0 })).toBe("no change vs prev")
  })

  it("stays blank on rows without a comparable prev", () => {
    expect(mockDeltaArrowText({ delta_vs_prev: null })).toBeNull()
    expect(mockDeltaArrowText({ delta_vs_prev: 0 })).toBe("no change vs prev")
    expect(mockDeltaArrowText({ delta_vs_prev: Number.NaN })).toBeNull()
  })
})
