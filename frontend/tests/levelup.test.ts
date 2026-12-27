import { describe, expect, it } from "vitest"
import { confettiPieces, normalizeXp } from "../src/SarvamLevelUp"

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

// The level-up burst: 14 pieces, deterministic per level, all inside the card.
describe("confettiPieces", () => {
  it("lays out a fixed-size deterministic burst", () => {
    const a = confettiPieces(2)
    const b = confettiPieces(2)
    expect(a).toEqual(b)
    expect(a).toHaveLength(14)
    for (const p of a) {
      expect(p.left).toBeGreaterThanOrEqual(0)
      expect(p.left).toBeLessThan(100)
      expect(p.hue).toBeGreaterThanOrEqual(0)
      expect(p.hue).toBeLessThan(360)
      expect(p.rot).toBeGreaterThanOrEqual(-70)
      expect(p.rot).toBeLessThanOrEqual(70)
    }
  })

  it("paints a different burst for a different level", () => {
    expect(confettiPieces(1)).not.toEqual(confettiPieces(3))
  })
})
