import { describe, it, expect } from "vitest"
import { medianMockMinutes } from "./SarvamMockTest"

const t = (elapsed_seconds: number | null) => ({ date: null, minutes: 45, elapsed_seconds })

describe("medianMockMinutes", () => {
  it("returns the median of stored elapsed seconds in minutes", () => {
    expect(medianMockMinutes([t(600), t(1800), t(3480)])).toBe(30)
    expect(medianMockMinutes([t(600), t(1800)])).toBe(20)
    expect(medianMockMinutes([t(1750)])).toBe(29)
  })
  it("stays bare without elapsed rows", () => {
    expect(medianMockMinutes([t(null)])).toBe(null)
    expect(medianMockMinutes([])).toBe(null)
  })
})
