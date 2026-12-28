import { describe, expect, it } from "vitest"
import { sampleFromExpected } from "../src/SarvamVoiceAnswer"

// The sample chip gives a judge a one-click voice-lane demo with no mic:
// it grades a deterministic sample derived from the expected answer.

describe("sampleFromExpected", () => {
  it("short answers pass through untouched", () => {
    expect(sampleFromExpected("Newton")).toBe("Newton")
    expect(sampleFromExpected("a b c")).toBe("a b c")
  })

  it("long answers keep most words and hint the rest", () => {
    const s = sampleFromExpected("one two three four five six seven")
    expect(s.startsWith("one two three four")).toBe(true)
    expect(s).toContain("five")
    expect(s).toContain("six")
  })

  it("is deterministic for the same input", () => {
    expect(sampleFromExpected("x y z w v u t")).toBe(
      sampleFromExpected("x y z w v u t"),
    )
  })
})
