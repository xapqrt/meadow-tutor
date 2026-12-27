import { describe, expect, it } from "vitest"
import { normalizeGradeMix } from "../src/SarvamGradeMix"

describe("normalizeGradeMix", () => {
  it("keeps a well-formed mix whose counts sum to reviews", () => {
    const n = normalizeGradeMix({
      counts: { again: 1, hard: 0, good: 2, easy: 1 },
      reviews: 4,
      again_rate: 25,
    })
    expect(n).not.toBeNull()
    expect(n!.counts.good).toBe(2)
    expect(n!.reviews).toBe(4)
    expect(n!.again_rate).toBe(25)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeGradeMix({ counts: { again: 2, hard: 0, good: 0, easy: 0 }, reviews: 1, again_rate: 100 })).toBeNull()
    expect(normalizeGradeMix({ counts: { again: -1, hard: 0, good: 0, easy: 0 }, reviews: 0, again_rate: 0 })).toBeNull()
    expect(normalizeGradeMix({ counts: { again: 1 }, reviews: 1, again_rate: 100 })).toBeNull()
    expect(normalizeGradeMix({ counts: { again: 0, hard: 0, good: 0, easy: 0 }, reviews: 0, again_rate: 120 })).toBeNull()
    expect(normalizeGradeMix(null)).toBeNull()
  })
})
