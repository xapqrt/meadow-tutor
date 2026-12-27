import { describe, expect, it } from "vitest"
import { normalizeWeeklyDigest } from "../src/SarvamWeeklyDigest"

// The weekly digest adapter composes the Sunday summary row block on the desk.
describe("normalizeWeeklyDigest", () => {
  it("keeps a well-formed digest and its rows", () => {
    const n = normalizeWeeklyDigest({
      week_start: "2026-12-21", week_end: "2026-12-27",
      this_week: { reviews: 4, recalled: 3, accuracy: 75, active_days: 2 },
      prev_week: { reviews: 0, recalled: 0, accuracy: null, active_days: 0 },
      delta_accuracy: null,
      streak: { current: 2, best: 5, active_days: 3, last_active: "2026-12-27", today_active: true },
      weakest: { topic: "Thermo", reviews: 2, recalled: 1, accuracy: 50 },
      best: null,
    })
    expect(n).not.toBeNull()
    expect(n && n.this_week.accuracy).toBe(75)
    expect(n && n.weakest && n.weakest.topic).toBe("Thermo")
    expect(n && n.best).toBeNull()
  })

  it("rejects malformed payloads and impossible rows", () => {
    expect(normalizeWeeklyDigest({ week_start: "junk" })).toBeNull()
    expect(normalizeWeeklyDigest({ week_start: "2026-12-21", week_end: "2026-12-27", this_week: { reviews: 2, recalled: 5, accuracy: 100, active_days: 1 }, prev_week: { reviews: 0, recalled: 0, accuracy: null, active_days: 0 }, delta_accuracy: null, streak: { current: 0, best: 0, active_days: 0 }, weakest: null, best: null })).toBeNull()
    expect(normalizeWeeklyDigest(null)).toBeNull()
    expect(normalizeWeeklyDigest("junk")).toBeNull()
  })
})
