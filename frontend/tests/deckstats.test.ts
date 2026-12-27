import { describe, expect, it } from "vitest"
import { normalizeDeckStats } from "../src/SarvamDeckStats"

// The deck-stats adapter: whatever the stats endpoint returns flows through
// normalizeDeckStats before the desk card prints a single number.
describe("normalizeDeckStats", () => {
  it("keeps a well-formed stats reply", () => {
    const n = normalizeDeckStats({
      total: 6, due: 2, learned: 3, fresh: 1, reviews: 9, again_rate: 22,
      next_due: "2026-12-28T06:00:00+00:00",
    })
    expect(n).not.toBeNull()
    expect(n!.total).toBe(6)
    expect(n!.due).toBe(2)
    expect(n!.learned).toBe(3)
    expect(n!.againRate).toBe(22)
    expect(n!.nextDue).toBe("2026-12-28T06:00:00+00:00")
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeDeckStats({ total: "6", due: 1, learned: 0, fresh: 0, reviews: 0, again_rate: 0 })).toBeNull()
    expect(normalizeDeckStats({ total: 1, due: 0 })).toBeNull()
    expect(normalizeDeckStats(null)).toBeNull()
  })
})
