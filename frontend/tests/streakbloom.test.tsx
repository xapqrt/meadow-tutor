import { describe, expect, it } from "vitest"
import { lastScoredMock, mockBloomPct, bloomAria } from "../src/SarvamStreak"

describe("streak garden bloom (card 79)", () => {
  it("takes the last scored mock, skipping unscored entries", () => {
    expect(lastScoredMock([])).toBe(null)
    expect(lastScoredMock([{ score: null, max: 8 }, { score: 4, max: 8 }])).toEqual({ score: 4, max: 8 })
    expect(lastScoredMock([{ score: 5, max: 0 }])).toBe(null)
    expect(lastScoredMock([{ score: 6, max: 8 }, { score: null, max: 8 }])).toEqual({ score: 6, max: 8 })
  })
  it("computes the percent, guarding a zero max", () => {
    expect(mockBloomPct(4, 8)).toBe(50)
    expect(mockBloomPct(8, 8)).toBe(100)
    expect(mockBloomPct(0, 10)).toBe(0)
    expect(mockBloomPct(5, 0)).toBe(null)
  })
  it("blooms strictly above the 70 percent bar", () => {
    expect(bloomAria(70)).toBe(null)
    expect(bloomAria(71)).toContain("71 percent")
    expect(bloomAria(100)).toContain("100 percent")
    expect(bloomAria(null)).toBe(null)
  })
})
