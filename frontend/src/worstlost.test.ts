import { describe, expect, it } from "vitest"
import { worstLostSection, type MTPostmortem } from "./SarvamMockTest"

function pm(per_subject: Record<string, { score: number; max: number }>): MTPostmortem {
  return { score: 4, max: 10, minutes: 5, weakest_subject: "", drill_next: "", per_subject }
}

describe("worstLostSection", () => {
  it("names the section with the most lost points", () => {
    expect(worstLostSection(pm({ Physics: { score: 2, max: 5 }, Optics: { score: 2, max: 3 } }))).toBe("Most points lost: Physics (3 of 5)")
  })

  it("stays null on a tie", () => {
    expect(worstLostSection(pm({ Physics: { score: 2, max: 4 }, Optics: { score: 1, max: 3 } }))).toBe(null)
  })

  it("stays null when nothing was lost", () => {
    expect(worstLostSection(pm({ Physics: { score: 5, max: 5 } }))).toBe(null)
  })

  it("stays null on an empty postmortem", () => {
    expect(worstLostSection(null)).toBe(null)
    expect(worstLostSection(pm({}))).toBe(null)
  })
})
