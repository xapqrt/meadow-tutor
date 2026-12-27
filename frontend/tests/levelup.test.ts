import { describe, expect, it } from "vitest"
import { normalizeXp } from "../src/SarvamLevelUp"

// The level adapter: the /level-xp reply flows through normalizeXp
// before the desk card prints a single number.
describe("normalizeXp", () => {
  it("keeps a well-formed level reply", () => {
    const n = normalizeXp({ total_reviews: 12, correct: 9, xp: 165, level: 2, xp_into_level: 65, xp_for_next: 35 })
    expect(n).not.toBeNull()
    expect(n!.level).toBe(2)
    expect(n!.xp).toBe(165)
    expect(n!.xpIntoLevel).toBe(65)
    expect(n!.xpForNext).toBe(35)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeXp({ total_reviews: 1, xp: 10 })).toBeNull()
    expect(normalizeXp({ xp: -3, level: 1 })).toBeNull()
    expect(normalizeXp(null)).toBeNull()
  })
})
