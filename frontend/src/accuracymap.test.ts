import { describe, expect, it } from "vitest"
import { subjectAccuracy, accuracyLine } from "./SarvamMockTest"

describe("subjectAccuracy", () => {
  it("renders nothing without data", () => {
    expect(subjectAccuracy(null)).toEqual([])
    expect(subjectAccuracy(undefined)).toEqual([])
    expect(subjectAccuracy("x")).toEqual([])
  })
  it("keeps well-formed rows and drops malformed ones", () => {
    const rows = subjectAccuracy([{ subject: "physics", total: 10, right: 6, pct: 60.0 }, { subject: 3 }, null, { subject: "maths", pct: "x" }])
    expect(rows).toEqual([{ subject: "physics", total: 10, right: 6, pct: 60.0 }])
  })
  it("joins subjects weakest-first into one line", () => {
    expect(accuracyLine({ subject_accuracy: [{ subject: "chemistry", total: 5, right: 2, pct: 40 }, { subject: "maths", total: 5, right: 5, pct: 100 }] })).toBe("chemistry 40% \u00b7 maths 100%")
    expect(accuracyLine({ subject_accuracy: [] })).toBeNull()
    expect(accuracyLine(null)).toBeNull()
  })
})
