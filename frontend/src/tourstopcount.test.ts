import { describe, expect, it } from "vitest"
import { DEMO_TOUR_STEPS, tourStopCopy } from "./SarvamDemoTour"

describe("card: tour intro copy tracks the step count", () => {
  it("says the current number of stops", () => {
    expect(tourStopCopy(DEMO_TOUR_STEPS.length)).toContain(`${DEMO_TOUR_STEPS.length} stops`)
    expect(DEMO_TOUR_STEPS.length).toBe(8)
  })
  it("does not claim a fixed seven", () => {
    expect(tourStopCopy(7)).toContain("7 stops")
    expect(tourStopCopy(7)).not.toContain("seven")
  })
})
