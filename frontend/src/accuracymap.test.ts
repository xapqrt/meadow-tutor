import { describe, expect, it } from "vitest"
import { subjectAccuracy, accuracyLine, accuracyParts, accuracyLegend } from "./SarvamMockTest"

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
describe("accuracyParts", () => {
  it("flags the lowest-pct subject", () => {
    expect(accuracyParts({ subject_accuracy: [{ subject: "chemistry", total: 5, right: 2, pct: 40 }, { subject: "maths", total: 5, right: 5, pct: 100 }] })).toEqual([
      { subject: "chemistry", pct: 40, weakest: true },
      { subject: "maths", pct: 100, weakest: false },
    ])
  })
  it("marks every subject tied at the minimum, so the line names the tie", () => {
    expect(accuracyParts({ subject_accuracy: [{ subject: "a", total: 2, right: 1, pct: 50 }, { subject: "b", total: 2, right: 1, pct: 50 }] })).toEqual([
      { subject: "a", pct: 50, weakest: true },
      { subject: "b", pct: 50, weakest: true },
    ])
  })
  it("marks all three on a three-way tie", () => {
    expect(accuracyParts({ subject_accuracy: [{ subject: "a", total: 2, right: 1, pct: 50 }, { subject: "b", total: 2, right: 1, pct: 50 }, { subject: "c", total: 2, right: 1, pct: 50 }] })).toEqual([
      { subject: "a", pct: 50, weakest: true },
      { subject: "b", pct: 50, weakest: true },
      { subject: "c", pct: 50, weakest: true },
    ])
  })
  it("null-safe", () => {
    expect(accuracyParts({ subject_accuracy: [] })).toBeNull()
    expect(accuracyParts(null)).toBeNull()
  })
})

describe("accuracyLegend", () => {
  it("names what the pct covers when rows exist", () => {
    expect(accuracyLegend({ subject_accuracy: [{ subject: "chemistry", total: 5, right: 2, pct: 40 }] })).toBe("pct = correct \u00f7 answered per subject, across all logged mocks")
  })
  it("null-safe with no rows", () => {
    expect(accuracyLegend({ subject_accuracy: [] })).toBeNull()
    expect(accuracyLegend(null)).toBeNull()
  })
})
