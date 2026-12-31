import { describe, it, expect } from "vitest"
import { drillCtaLabel, drillCtaAria, drillHashFor, drillCtaSublabel } from "./SarvamMockTest"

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

describe("drillCtaSublabel", () => {
  it("names the real drill length, cards not invented minutes", () => {
    expect(drillCtaSublabel()).toBe("up to 5 cards, no timer")
  })
  it("is stable across calls (pure constant)", () => {
    expect(drillCtaSublabel()).toBe(drillCtaSublabel())
  })
})
