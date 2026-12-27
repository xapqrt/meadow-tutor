import { describe, expect, it } from "vitest"
import { normalizeStreak } from "../src/SarvamStreak"

// The streak adapter: the /streak reply flows through normalizeStreak
// before the desk card prints a single number.
describe("normalizeStreak", () => {
  it("keeps a well-formed streak reply", () => {
    const n = normalizeStreak({ current: 3, best: 7, active_days: 12, last_active: "2026-12-26", today_active: true })
    expect(n).not.toBeNull()
    expect(n!.current).toBe(3)
    expect(n!.best).toBe(7)
    expect(n!.activeDays).toBe(12)
    expect(n!.lastActive).toBe("2026-12-26")
    expect(n!.todayActive).toBe(true)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeStreak({ current: "3", best: 1, active_days: 1 })).toBeNull()
    expect(normalizeStreak({ current: 1, active_days: 2 })).toBeNull()
    expect(normalizeStreak(null)).toBeNull()
  })
})
