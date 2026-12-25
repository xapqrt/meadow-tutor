import { describe, expect, it } from "vitest"
import { normalizeTeachBack } from "../src/SarvamTeachBack"

// The teach-back adapter: grade required, transcript optional, junk dropped.
describe("normalizeTeachBack", () => {
  it("passes through marks, coverage, gaps and the note", () => {
    const n = normalizeTeachBack({
      transcript: "Entropy badhta hai jab system random ho jaye",
      grade: {
        coverage: 62,
        gaps: ["Mock gap: edge case nahi bola.", "", 42],
        marks: 5.2,
        examiner_note: "Mock marking-scheme note: partial credit for setup.",
      },
    })
    expect(n).not.toBeNull()
    expect(n!.transcript).toBe("Entropy badhta hai jab system random ho jaye")
    expect(n!.grade.marks).toBe(5.2)
    expect(n!.grade.coverage).toBe(62)
    expect(n!.grade.gaps).toEqual(["Mock gap: edge case nahi bola."])
    expect(n!.grade.examiner_note).toContain("partial credit")
  })

  it("rejects missing grades and empty junk", () => {
    expect(normalizeTeachBack(null)).toBeNull()
    expect(normalizeTeachBack("nope")).toBeNull()
    expect(normalizeTeachBack({ transcript: "only text" })).toBeNull()
    const minimal = normalizeTeachBack({ grade: {} })
    expect(minimal).not.toBeNull()
    expect(minimal!.grade.marks).toBeUndefined()
    expect(minimal!.grade.gaps).toBeUndefined()
  })
})
