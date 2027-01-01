import { describe, it, expect } from "vitest"
import { drillCtaLabel, drillCtaAria, drillHashFor, drillCtaSublabel, drillTopicAccuracyTitle } from "./SarvamMockTest"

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

describe("drillCtaSublabel names the weakest subject (0700 fire)", () => {
  it("prepends the subject when one is set, keeps the real length", () => {
    expect(drillCtaSublabel("chemistry")).toBe("targets chemistry, up to 5 cards, no timer")
  })
  it("falls back to the static length on blank or missing subject", () => {
    expect(drillCtaSublabel(null)).toBe("up to 5 cards, no timer")
    expect(drillCtaSublabel("  ")).toBe("up to 5 cards, no timer")
  })
})

describe("drillTopicAccuracyTitle shows the topic accuracy (0915 fire, queue 148)", () => {
  const acc = [{ subject: "Chemistry", total: 55, right: 23, pct: 42 }]
  it("names the subject, its pct and the count basis", () => {
    expect(drillTopicAccuracyTitle("chemistry", acc, 31)).toBe("Chemistry: 42% right across 31 logged mocks (23 of 55 right)")
  })
  it("matches case-insensitively", () => {
    expect(drillTopicAccuracyTitle("CHEMISTRY", acc, null)).toBe("Chemistry: 42% right (23 of 55 right)")
  })
  it("null when the subject has no accuracy row", () => {
    expect(drillTopicAccuracyTitle("physics", acc, 31)).toBeNull()
    expect(drillTopicAccuracyTitle("physics", [], 31)).toBeNull()
  })
})
