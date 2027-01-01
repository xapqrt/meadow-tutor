import { describe, it, expect } from "vitest"
import { planAheadLine, planLightestDay } from "./SarvamPlan"
import type { StudyPlan } from "./SarvamPlan"

function plan(total: number[], opts: { verdict?: StudyPlan["verdict"]; req?: number; cur?: number } = {}): StudyPlan {
  return {
    days: ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"],
    due: total.map((t) => t),
    catchup: total.map(() => 0),
    total,
    required_daily: opts.req === undefined ? 3 : opts.req,
    current_daily: opts.cur === undefined ? 5 : opts.cur,
    verdict: opts.verdict === undefined ? "on track" : opts.verdict,
    shortfall: 0,
    note: "",
  }
}

describe("planAheadLine", () => {
  it("names the pace numbers and the lightest day when ahead", () => {
    const r = planAheadLine(plan([4, 6, 12, 9, 5, 2, 1]))
    expect(r).toBe("Pace 5/day vs required 3/day, ahead \u00b7 lightest day: Sun 01-10, 1 cards")
  })
  it("stays null when behind, on pace, or the target is unknown", () => {
    expect(planAheadLine(plan([4, 6, 12, 9, 5, 2, 1], { verdict: "behind", req: 8, cur: 5 }))).toBeNull()
    expect(planAheadLine(plan([4, 6, 12, 9, 5, 2, 1], { req: 5, cur: 5 }))).toBeNull()
    expect(planAheadLine(plan([4, 6, 12, 9, 5, 2, 1], { req: null as unknown as number, cur: 5 }))).toBeNull()
    expect(planAheadLine(null)).toBeNull()
  })
  it("keeps the earliest day on a lightest tie", () => {
    const r = planLightestDay(plan([3, 3, 6, 3, 3, 3, 3]))
    expect(r).toEqual({ label: "Mon 01-04", total: 3 })
  })
})
