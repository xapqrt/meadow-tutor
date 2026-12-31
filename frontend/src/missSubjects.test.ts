import { describe, it, expect } from "vitest"
import { missSubjectCountText } from "./SarvamMockTest"

const rows = (subjects: string[]) =>
  subjects.map((subject, i) => ({ id: "q" + i, subject, question: "q" + i, marks: 4 }))

describe("missSubjectCountText", () => {
  it("counts misses per subject, busiest first", () => {
    const out = missSubjectCountText(rows(["Physics", "Chemistry", "Physics", "Physics", "Maths"]))
    expect(out).toBe("by subject: Physics 3 \u00b7 Chemistry 1 \u00b7 Maths 1")
  })
  it("stays bare with no rows", () => {
    expect(missSubjectCountText([])).toBe(null)
    expect(missSubjectCountText(null)).toBe(null)
  })
})
