import { describe, expect, it } from "vitest"
import { normalizeMockTrend, mockTrendText } from "./trendarrow"

describe("normalizeMockTrend", () => {
  it("is null on empty or unknown trend values", () => {
    expect(normalizeMockTrend(null)).toBeNull()
    expect(normalizeMockTrend({})).toBeNull()
    expect(normalizeMockTrend({ trend: "sideways" })).toBeNull()
  })
  it("reads the endpoint's trend verdict", () => {
    expect(normalizeMockTrend({ trend: "up" })).toBe("up")
    expect(normalizeMockTrend({ trend: "down" })).toBe("down")
    expect(normalizeMockTrend({ trend: "flat" })).toBe("flat")
  })
  it("shows arrows for up and down, hides flat", () => {
    expect(mockTrendText("up")).toContain("trend up")
    expect(mockTrendText("down")).toContain("trend down")
    expect(mockTrendText("flat")).toBeNull()
    expect(mockTrendText(null)).toBeNull()
  })
})
