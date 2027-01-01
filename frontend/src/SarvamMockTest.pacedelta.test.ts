import { describe, it, expect } from "vitest"
import { paceDeltaText } from "./SarvamMockTest"

describe("paceDeltaText", () => {
  it("returns null when either elapsed capture is missing", () => {
    expect(paceDeltaText({ elapsed_seconds: 1800 }, { elapsed_seconds: null })).toBeNull()
    expect(paceDeltaText({ elapsed_seconds: null }, { elapsed_seconds: 1500 })).toBeNull()
    expect(paceDeltaText(null, { elapsed_seconds: 1500 })).toBeNull()
  })
  it("shows signed minutes vs the previous attempt", () => {
    expect(paceDeltaText({ elapsed_seconds: 2100 }, { elapsed_seconds: 1800 })).toBe("+5 min vs prev")
    expect(paceDeltaText({ elapsed_seconds: 1500 }, { elapsed_seconds: 1800 })).toBe("-5 min vs prev")
  })
  it("shows same time when the delta rounds to zero", () => {
    expect(paceDeltaText({ elapsed_seconds: 1801 }, { elapsed_seconds: 1799 })).toBe("same time as prev")
  })
})
