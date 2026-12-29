import { describe, expect, it } from "vitest"
import { bestMockPct } from "./SarvamMockTest"

describe("bestMockPct", () => {
  it("returns the best percent across logged mocks", () => {
    expect(bestMockPct([{ score: 3, max: 6 }, { score: 5, max: 6 }, { score: null, max: 6 }])).toBe(83)
  })
  it("returns null when no attempt has a score", () => {
    expect(bestMockPct([{ score: null, max: 6 }])).toBeNull()
    expect(bestMockPct([])).toBeNull()
  })
})
