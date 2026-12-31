import { describe, it, expect } from "vitest"
import { drillRestartLabel } from "./SarvamDrill"

describe("drillRestartLabel", () => {
  it("names the deck being restarted", () => {
    expect(drillRestartLabel("Kinematics")).toBe("Restart the Kinematics drill from the first card without reloading")
  })
  it("falls back to the plain label before the deck loads", () => {
    expect(drillRestartLabel(null)).toBe("Restart the drill from the first card without reloading")
    expect(drillRestartLabel(undefined)).toBe("Restart the drill from the first card without reloading")
  })
})
