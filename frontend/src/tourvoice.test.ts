import { describe, expect, it } from "vitest"
import { DEMO_TOUR_STEPS, tourNext, tourPrev, tourStart } from "./SarvamDemoTour"
import { JUMP_LABELS } from "./jumpnav"

describe("card 95: voice answer tour step", () => {
  it("walks the voice answer card", () => {
    const step = DEMO_TOUR_STEPS.find((s) => s.find === "Voice answer")
    expect(step).toBeDefined()
    expect(step!.title.trim().length).toBeGreaterThan(0)
    expect(step!.body.length).toBeGreaterThan(20)
  })
  it("its find target names a real jump-nav card", () => {
    expect(JUMP_LABELS).toContain("Voice answer")
  })
  it("navigation stays null-safe with the extra step", () => {
    const n = DEMO_TOUR_STEPS.length
    expect(n).toBe(8)
    expect(tourNext(tourStart(), n)).toBe(1)
    expect(tourNext(n - 1, n)).toBe(null)
    expect(tourPrev(0)).toBe(null)
    expect(tourPrev(null)).toBe(null)
  })
})
