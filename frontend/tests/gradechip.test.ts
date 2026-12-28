import { describe, expect, it } from "vitest"
import { SAMPLE_GRADE, normalizeGrade } from "../src/SarvamGrade"

// The sample chip gives a judge a one-click grading demo with no typing:
// the bundled sample runs the exact same examiner-grade flow.

describe("sample grade lane", () => {
  it("bundles a filled question and student answer", () => {
    expect(SAMPLE_GRADE.q.trim().length).toBeGreaterThan(20)
    expect(SAMPLE_GRADE.a.trim().split(/\s+/).length).toBeGreaterThan(15)
  })

  it("grades a realistic sample response shape", () => {
    const n = normalizeGrade({ marks: 3, coverage: 78, gaps: ["states the law in formula form"], examiner_note: "solid" }, 4)
    expect(n?.marks).toBe(3)
    expect(n?.coverage).toBe(78)
    expect(n?.gaps).toEqual(["states the law in formula form"])
  })

  it("caps marks at the ceiling", () => {
    expect(normalizeGrade({ marks: 9 }, 4)?.marks).toBe(4)
  })
})
