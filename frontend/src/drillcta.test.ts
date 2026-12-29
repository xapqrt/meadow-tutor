import { describe, it, expect } from "vitest"
import { drillCtaLabel, drillCtaAria, drillHashFor, chronicChip } from "./SarvamMockTest"

describe("drillCtaLabel / drillCtaAria (card 99 weakest-subject drill CTA)", () => {
  it("names the chronic weakest subject", () => {
    expect(drillCtaLabel("chemistry")).toBe("Drill chemistry")
    expect(drillCtaAria("chemistry", 23)).toBe("Start the drill for chemistry, the weakest subject across 23 logged mocks")
  })
  it("stays null on blank or missing subject", () => {
    expect(drillCtaLabel(null)).toBeNull()
    expect(drillCtaLabel("  ")).toBeNull()
    expect(drillCtaAria(null, 1)).toBeNull()
  })
  it("writes the same drill-topic hash the podium rows deep-link with", () => {
    expect(drillHashFor("chemistry")).toBe("#drill-topic=" + encodeURIComponent("chemistry"))
  })
})
