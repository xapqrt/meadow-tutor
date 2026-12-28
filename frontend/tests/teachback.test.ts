import { describe, expect, it } from "vitest"
import { SAMPLE_TEACH, normalizeTeachBack } from "../src/SarvamTeachBack"

// The sample chip gives a judge a one-click teach-back demo with no typing:
// the bundled sample runs the exact same teach-back grade flow.

describe("sample teach lane", () => {
  it("bundles a filled topic and explanation", () => {
    expect(SAMPLE_TEACH.topic.trim().length).toBeGreaterThan(5)
    expect(SAMPLE_TEACH.text.trim().split(/\s+/).length).toBeGreaterThan(20)
  })

  it("grades a realistic sample response shape", () => {
    const n = normalizeTeachBack({ grade: { coverage: 75, marks: 7, gaps: ["inertia"], examiner_note: "solid" } })
    expect(n?.grade.coverage).toBe(75)
    expect(n?.grade.gaps).toEqual(["inertia"])
  })
})
