import { describe, it, expect } from "vitest"
import { planHeaviestDay } from "./SarvamPlan"
import type { StudyPlan } from "./SarvamPlan"

function plan(total: number[]): StudyPlan {
  return {
    days: ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"],
    due: total.map((t) => t),
    catchup: total.map(() => 0),
    total,
    required_daily: 10,
    current_daily: 5,
    verdict: "behind",
    shortfall: 3,
    note: "",
  }
}

describe("planHeaviestDay", () => {
  it("names the heaviest day with its total load", () => {
    const r = planHeaviestDay(plan([4, 6, 12, 9, 5, 2, 1]))
    expect(r).toEqual({ label: "Wed 01-06", total: 12 })
  })
  it("keeps the first day on a tie and stays null-safe", () => {
    const r = planHeaviestDay(plan([7, 7, 3, 3, 3, 3, 3]))
    expect(r).toEqual({ label: "Mon 01-04", total: 7 })
    expect(planHeaviestDay(null)).toBeNull()
  })
})
