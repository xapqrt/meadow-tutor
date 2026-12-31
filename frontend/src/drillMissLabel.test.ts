import { describe, it, expect } from "vitest"
import { drillMissLabel } from "./SarvamDrill"

describe("drillMissLabel", () => {
  it("names the topic being marked missed", () => {
    expect(drillMissLabel("Kinematics")).toBe("Missed it: Kinematics, reset streak, next card")
    expect(drillMissLabel("Organic Chemistry")).toBe("Missed it: Organic Chemistry, reset streak, next card")
  })
})
