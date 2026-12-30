import { describe, expect, it } from "vitest"
import { normalizeStreak, streakFreezeLine } from "./SarvamStreak"

describe("streak freeze forecast", () => {
  it("normalizes the freeze fields from the backend", () => {
    const s = normalizeStreak({ current: 18, best: 18, active_days: 18, last_active: "2026-12-28", today_active: true, freezes_left: 1, next_freeze_in: 2 })
    expect(s).not.toBeNull()
    expect(s!.freezesLeft).toBe(1)
    expect(s!.nextFreezeIn).toBe(2)
  })

  it("names the next freeze when one is already in hand", () => {
    const line = streakFreezeLine({ current: 18, best: 18, activeDays: 18, lastActive: "2026-12-28", todayActive: true, freezesLeft: 1, freezesEarned: null, freezesUsed: null, nextFreezeIn: 2 })
    expect(line).toBe("1 freeze in hand, next in 2 active days")
  })

  it("stays plain when nothing is in hand", () => {
    const line = streakFreezeLine({ current: 2, best: 2, activeDays: 2, lastActive: null, todayActive: false, freezesLeft: 0, freezesEarned: null, freezesUsed: null, nextFreezeIn: 5 })
    expect(line).toBe("Next freeze in 5 active days")
  })

  it("hides on a dead streak and on an older backend", () => {
    expect(streakFreezeLine({ current: 0, best: 0, activeDays: 0, lastActive: null, todayActive: false, freezesLeft: 0, freezesEarned: null, freezesUsed: null, nextFreezeIn: 7 })).toBeNull()
    expect(streakFreezeLine({ current: 4, best: 9, activeDays: 4, lastActive: null, todayActive: false, freezesLeft: null, freezesEarned: null, freezesUsed: null, nextFreezeIn: null })).toBeNull()
  })
})
