import { describe, expect, it } from "vitest"
import { normalizeConfusion } from "../src/SarvamConfusionPairs"

describe("normalizeConfusion", () => {
  it("accepts a well-formed payload", () => {
    const d = normalizeConfusion({ pairs: [{ topics: ["Optics", "Refraction"], shared_questions: 1 }], total: 1 })
    expect(d).not.toBeNull()
    expect(d!.total).toBe(1)
    expect(d!.pairs[0].topics).toEqual(["Optics", "Refraction"])
    expect(d!.pairs[0].sharedQuestions).toBe(1)
  })

  it("accepts an empty pairs list", () => {
    expect(normalizeConfusion({ pairs: [], total: 0 })).toEqual({ pairs: [], total: 0 })
  })

  it("rejects malformed shapes", () => {
    expect(normalizeConfusion(null)).toBeNull()
    expect(normalizeConfusion({})).toBeNull()
    expect(normalizeConfusion({ pairs: "no", total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A"], shared_questions: 1 }], total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A", "B"], shared_questions: 0 }], total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A", 5], shared_questions: 1 }], total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A", "B"] }], total: 1 })).toBeNull()
  })
})
