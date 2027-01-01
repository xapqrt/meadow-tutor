import { describe, it, expect } from "vitest"
import { planBehindLine } from "./SarvamPlan"
import type { StudyPlan } from "./SarvamPlan"

function plan(total: number[], opts: { verdict?: StudyPlan["verdict"]; req?: number | null; cur?: number; short?: number } = {}): StudyPlan {
  return {
    days: ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"],
    due: total.map((t) => t),
    catchup: total.map(() => 0),
    total,
    required_daily: opts.req === undefined ? 8 : opts.req,
    current_daily: opts.cur === undefined ? 5 : opts.cur,
    verdict: opts.verdict === undefined ? "behind" : opts.verdict,
    shortfall: opts.short === undefined ? 3 : opts.short,
    note: "",
  }
}

describe("planBehindLine", () => {
  it("keeps the pace numbers and names the worst day against the target", () => {
    const r = planBehindLine(plan([4, 6, 12, 9, 5, 2, 1]))
    expect(r).toBe("Pace 5/day vs required 8/day, 3 cards short - worst day: Wed 01-06, 12 cards vs 8/day target")
  })
  it("stays null when on track or the target is unknown", () => {
    expect(planBehindLine(plan([4, 6, 12, 9, 5, 2, 1], { verdict: "on track", req: 3, cur: 5 }))).toBeNull()
    expect(planBehindLine(plan([4, 6, 12, 9, 5, 2, 1], { req: null }))).toBeNull()
    expect(planBehindLine(null)).toBeNull()
  })
  it("keeps the earliest day on a heaviest tie", () => {
    const r = planBehindLine(plan([7, 7, 3, 3, 3, 3, 3], { short: 9 }))
    expect(r).toContain("worst day: Mon 01-04, 7 cards")
  })
})
