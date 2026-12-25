import { describe, expect, it } from "vitest"
import { normalizeGrade } from "../src/SarvamGrade"

describe("normalizeGrade", () => {
  it("clamps marks to the ceiling and keeps only valid gaps", () => {
    const n = normalizeGrade(
      { marks: 7.5, coverage: 120, gaps: ["units miss hue", "  ", 5], examiner_note: "partial credit for setup" },
      4,
    )
    expect(n).not.toBeNull()
    expect(n!.marks).toBe(4)
    expect(n!.coverage).toBe(100)
    expect(n!.gaps).toEqual(["units miss hue"])
    expect(n!.note).toBe("partial credit for setup")
  })

  it("rejects non-objects and bad marks", () => {
    expect(normalizeGrade(null)).toBeNull()
    expect(normalizeGrade("no")).toBeNull()
    expect(normalizeGrade({ marks: -1 })).toBeNull()
    expect(normalizeGrade({ marks: 2.5, coverage: 60 })!.coverage).toBe(60)
  })
})
