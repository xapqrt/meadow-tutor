import { describe, expect, it } from "vitest"
import { drillStreakMilestone } from "./SarvamDrill"

describe("drillStreakMilestone", () => {
  it("celebrates at 5 in a row", () => {
    expect(drillStreakMilestone(5)).toContain("5 in a row")
  })
  it("celebrates at 10 in a row", () => {
    expect(drillStreakMilestone(10)).toContain("10 in a row")
  })
  it("stays silent everywhere else", () => {
    for (const s of [0, 1, 4, 6, 9, 11, 99, -1]) {
      expect(drillStreakMilestone(s)).toBeNull()
    }
  })
})
