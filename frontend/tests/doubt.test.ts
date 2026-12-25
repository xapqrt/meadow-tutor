import { describe, expect, it } from "vitest"
import { normalizeDoubt } from "../src/SarvamDoubt"

// The doubt adapter: {steps, answer} in, trimmed non-empty fields out, junk dropped.
describe("normalizeDoubt", () => {
  it("keeps non-empty steps and trims the answer", () => {
    expect(
      normalizeDoubt({
        steps: ["Mock step 1: likh do jo diya hai.", "   ", "Mock step 2: formula lagao."],
        answer: "  Mock final answer 7  ",
      }),
    ).toEqual({
      steps: ["Mock step 1: likh do jo diya hai.", "Mock step 2: formula lagao."],
      answer: "Mock final answer 7",
    })
  })

  it("rejects non-objects, empty steps and missing answers", () => {
    expect(normalizeDoubt(null)).toBe(null)
    expect(normalizeDoubt("nope")).toBe(null)
    expect(normalizeDoubt(["step"])).toBe(null)
    expect(normalizeDoubt({ steps: [], answer: "x" })).toBe(null)
    expect(normalizeDoubt({ steps: ["a"], answer: 7 })).toBe(null)
    expect(normalizeDoubt({ answer: "x" })).toBe(null)
  })
})
