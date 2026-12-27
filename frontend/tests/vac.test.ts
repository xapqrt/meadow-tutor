import { describe, expect, it } from "vitest"
import { normalizeVoiceGrade } from "../src/SarvamVoiceAnswer"

const good = {
  expected: "force equals mass times acceleration",
  said: "the force is equal to mass times acceleration",
  score: 78, verdict: "good", similarity: 0.73, missing: [], extra: [],
}

describe("normalizeVoiceGrade", () => {
  it("accepts a valid payload", () => {
    const p = normalizeVoiceGrade(good)
    expect(p).not.toBeNull()
    expect(p!.score).toBe(78)
    expect(p!.verdict).toBe("good")
  })
  it("rejects a bad verdict and out-of-range score", () => {
    expect(normalizeVoiceGrade({ ...good, verdict: "ok" })).toBeNull()
    expect(normalizeVoiceGrade({ ...good, score: 140 })).toBeNull()
    expect(normalizeVoiceGrade(null)).toBeNull()
  })
})
