import { describe, expect, it } from "vitest"
import { normalizeStudyPlan } from "../src/SarvamPlan"

// The plan adapter: the /plan reply flows through normalizeStudyPlan before
// the desk card prints a single row. Catch-up is suggestion, never due load.
describe("normalizeStudyPlan", () => {
  it("keeps a well-formed 7-day plan and recomputes totals", () => {
    const days = ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]
    const n = normalizeStudyPlan({
      days, due: [2, 0, 0, 0, 0, 0, 0], catchup: [43, 43, 43, 43, 43, 43, 43],
      required_daily: 10, current_daily: 0.1, verdict: "behind", shortfall: 300,
      note: "cards still unseen by exam day",
    })
    expect(n).not.toBeNull()
    expect(n!.total[0]).toBe(45)
    expect(n!.total[6]).toBe(43)
    expect(n!.catchup.reduce((a, b) => a + b, 0)).toBe(301)  // ceil spread, honest about the extra card
  })

  it("drops malformed replies instead of crashing the desk", () => {
    const ok = { days: ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"], due: [0, 0, 0, 0, 0, 0, 0], catchup: [0, 0, 0, 0, 0, 0, 0], required_daily: null, current_daily: 0, verdict: "on track", shortfall: 0, note: "x" }
    expect(normalizeStudyPlan({ ...ok, days: ok.days.slice(0, 6) })).toBeNull()
    expect(normalizeStudyPlan({ ...ok, verdict: "ahead" })).toBeNull()
    expect(normalizeStudyPlan({ ...ok, due: [-1, 0, 0, 0, 0, 0, 0] })).toBeNull()
    expect(normalizeStudyPlan({ ...ok, note: 5 })).toBeNull()
    expect(normalizeStudyPlan(null)).toBeNull()
  })
})
