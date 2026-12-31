import { describe, it, expect } from "vitest"
import { mockMedianScore } from "./SarvamMockTest"

const row = (score: number, max: number) => ({ score, max })

describe("mockMedianScore", () => {
  it("returns the median pct of scored rows", () => {
    expect(mockMedianScore([row(40, 50), row(80, 100), row(60, 100)])).toBe(80)
    expect(mockMedianScore([row(30, 60), row(90, 100)])).toBe(70)
  })
  it("stays bare under 2 scored rows and skips unscored", () => {
    expect(mockMedianScore([row(40, 50)])).toBe(null)
    expect(mockMedianScore([{ score: null, max: 100 }, row(40, 50)])).toBe(null)
  })
})
