import { describe, expect, it } from "vitest"
import { freezeMercyLine, normalizeStreak } from "./SarvamStreak"

const streak = (extra: Record<string, unknown>) =>
  normalizeStreak({ current: 8, best: 8, active_days: 9, last_active: "2026-12-30", today_active: true, freezes_left: 1, freezes_earned: 2, freezes_used: 1, next_freeze_in: 4, ...extra })!

describe("freezeMercyLine", () => {
  it("reads used of earned with what is left", () => {
    expect(freezeMercyLine(streak({}))).toBe("1 used of 2 earned, 1 left")
  })

  it("handles zero used and a missing left count", () => {
    expect(freezeMercyLine(streak({ freezes_used: 0, freezes_left: null }))).toBe("0 used of 2 earned")
  })

  it("stays hidden with nothing earned or no earned field", () => {
    expect(freezeMercyLine(streak({ freezes_earned: 0 }))).toBeNull()
    expect(freezeMercyLine(streak({ freezes_earned: null }))).toBeNull()
  })
})

describe("normalizeStreak freeze fields", () => {
  it("parses freezes_earned and freezes_used as nonnegative numbers", () => {
    expect(streak({}).freezesEarned).toBe(2)
    expect(streak({}).freezesUsed).toBe(1)
  })

  it("leaves them null on junk", () => {
    expect(streak({ freezes_used: "x" }).freezesUsed).toBeNull()
    expect(streak({ freezes_earned: -1 }).freezesEarned).toBeNull()
  })
})
