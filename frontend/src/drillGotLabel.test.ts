import { describe, it, expect } from "vitest"
import { drillGotLabel, drillMissLabel } from "./SarvamDrill"

describe("drillGotLabel", () => {
  it("names the topic being marked got", () => {
    expect(drillGotLabel("Kinematics")).toBe("Got it: Kinematics, mark correct, next card")
    expect(drillGotLabel("Thermodynamics")).toBe("Got it: Thermodynamics, mark correct, next card")
  })
  it("stays symmetric with the miss chip phrasing", () => {
    expect(drillGotLabel("Algebra").endsWith(", mark correct, next card")).toBe(true)
    expect(drillMissLabel("Algebra").endsWith(", reset streak, next card")).toBe(true)
  })
})
