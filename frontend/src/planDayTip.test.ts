import { describe, it, expect } from "vitest"
import { planDayTip } from "./SarvamPlan"

describe("planDayTip", () => {
  it("splits the total into due and catch-up", () => {
    expect(planDayTip(7, 5, 12)).toBe("Due 7 + catch-up 5 = 12 cards")
  })
  it("drops the catch-up clause when there is none", () => {
    expect(planDayTip(7, 0, 7)).toBe("Due 7 = 7 cards")
  })
})
