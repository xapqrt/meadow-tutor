import { describe, expect, it } from "vitest"
import { streakFrozenLine, type StudyStreak } from "./SarvamStreak"

function streak(o: Partial<StudyStreak>): StudyStreak {
  return { current: 5, best: 9, activeDays: 20, lastActive: null, todayActive: false, freezesLeft: 1, freezesEarned: 2, freezesUsed: 1, nextFreezeIn: 3, ...o }
}

describe("streakFrozenLine", () => {
  it("names the frozen chain with one bridged day", () => {
    expect(streakFrozenLine(streak({}))).toBe("1 missed day bridged by a freeze")
  })

  it("uses the plural for several bridges", () => {
    expect(streakFrozenLine(streak({ freezesUsed: 2 }))).toBe("2 missed days bridged by freezes")
  })

  it("stays hidden with nothing bridged", () => {
    expect(streakFrozenLine(streak({ freezesUsed: 0 }))).toBe(null)
  })

  it("stays hidden when freeze fields are missing", () => {
    expect(streakFrozenLine(streak({ freezesUsed: null }))).toBe(null)
  })

  it("stays hidden on a dead streak", () => {
    expect(streakFrozenLine(streak({ current: 0 }))).toBe(null)
  })
})
