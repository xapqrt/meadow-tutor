import { describe, it, expect } from "vitest"
import { drillModeLabel } from "./SarvamDrill"

describe("drillModeLabel", () => {
  it("names the live mode matching the cramstrip wording", () => {
    expect(drillModeLabel(true, false)).toBe("Cram mode")
    expect(drillModeLabel(false, true)).toBe("Cram preview")
    expect(drillModeLabel(false, false)).toBe("Normal mode")
    expect(drillModeLabel(true, true)).toBe("Cram mode")
    expect(drillModeLabel(undefined, false)).toBe("Normal mode")
  })
})
