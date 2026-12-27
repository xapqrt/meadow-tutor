import { describe, expect, it } from "vitest"
import { normalizeReviewClock } from "../src/SarvamReviewClock"

describe("normalizeReviewClock", () => {
  it("keeps a well-formed clock payload", () => {
    const n = normalizeReviewClock({
      buckets: [
        { window: "16-19", total: 4, correct: 3, accuracy: 75 },
        { window: "20-23", total: 2, correct: 1, accuracy: null },
      ],
      total: 6, best: "16-19", verdict: "sharpest window 16-19 (75% correct)",
    })
    expect(n).not.toBeNull()
    expect(n!.buckets[0].accuracy).toBe(75)
    expect(n!.buckets[1].accuracy).toBeNull()
    expect(n!.total).toBe(6)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeReviewClock(null)).toBeNull()
    expect(normalizeReviewClock({ buckets: [], total: 0, verdict: "x" })).toBeNull()
    expect(normalizeReviewClock({ buckets: [{ window: "", total: 1, correct: 0, accuracy: null }], total: 1, verdict: "x" })).toBeNull()
    expect(normalizeReviewClock({ buckets: [{ window: "16-19", total: 1, correct: 2, accuracy: null }], total: 1, verdict: "x" })).toBeNull()
    expect(normalizeReviewClock({ buckets: [{ window: "16-19", total: 1, correct: 1, accuracy: 120 }], total: 1, verdict: "x" })).toBeNull()
    expect(normalizeReviewClock({ buckets: [{ window: "16-19", total: 1, correct: 1, accuracy: null }], total: 1 })).toBeNull()
  })
})
