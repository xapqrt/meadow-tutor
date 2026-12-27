import { describe, expect, it } from "vitest"
import { examChipLabel } from "./SarvamReadiness"
import { normalizeCountdown } from "./SarvamCountdown"

describe("readiness card exam chip", () => {
  it("shows the pinned exam countdown readback", () => {
    expect(examChipLabel({ exam: "JEE", days_left: 146 })).toBe("JEE in 146 days")
    expect(examChipLabel({ exam: "JEE", days_left: 1 })).toBe("JEE in 1 day")
  })
  it("hides the chip when nothing is pinned or the date passed", () => {
    expect(examChipLabel(null)).toBe(null)
    expect(examChipLabel(normalizeCountdown({ exam: null, days_left: null }))).toBe(null)
    expect(examChipLabel({ exam: "JEE", days_left: -3 })).toBe(null)
  })
})
