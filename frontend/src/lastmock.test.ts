import { describe, it, expect } from "vitest"
import { normalizeLastMock, lastMockText } from "./lastmock"

describe("last-mock greeting chip", () => {
  it("picks the newest scored test and keeps its max and weakest subject", () => {
    const m = normalizeLastMock({ tests: [
      { score: 4, max: 10, weakest_subject: "Optics", date: "2026-12-28" },
      { score: 7, max: 10, weakest_subject: "Thermo", date: "2026-12-29" },
    ] })
    expect(m).toEqual({ score: 7, max: 10, weakest: "Thermo" })
    expect(lastMockText(m)).toBe("7/10 \u00b7 weakest Thermo")
  })
  it("skips unscored rows from the end", () => {
    const m = normalizeLastMock({ tests: [
      { score: 4, max: 10, weakest_subject: null },
      { score: null, max: null, weakest_subject: null },
    ] })
    expect(m).toEqual({ score: 4, max: 10, weakest: null })
    expect(lastMockText(m)).toBe("4/10")
  })
  it("returns null on empty, malformed and historyless payloads", () => {
    expect(normalizeLastMock(null)).toBeNull()
    expect(normalizeLastMock({ tests: [] })).toBeNull()
    expect(normalizeLastMock({ tests: [{ score: null }] })).toBeNull()
    expect(normalizeLastMock({ nope: 1 })).toBeNull()
    expect(lastMockText(null)).toBeNull()
  })
})

import { subjectAccuracyChip } from "./lastmock"

describe("subjectAccuracyChip", () => {
  it("matches a chapter subject case-insensitively from mock-history subject_accuracy", () => {
    expect(subjectAccuracyChip({ subject_accuracy: [{ subject: "Physics", total: 5, right: 4, pct: 80 }] }, "physics")).toBe("80%")
  })
  it("rounds fractional pct", () => {
    expect(subjectAccuracyChip({ subject_accuracy: [{ subject: "maths", pct: 61.7 }] }, "Maths")).toBe("62%")
  })
  it("returns null with no history or no matching subject", () => {
    expect(subjectAccuracyChip(null, "physics")).toBeNull()
    expect(subjectAccuracyChip({ subject_accuracy: [] }, "physics")).toBeNull()
    expect(subjectAccuracyChip({ subject_accuracy: [{ subject: "maths", pct: 62 }] }, "chemistry")).toBeNull()
    expect(subjectAccuracyChip({ subject_accuracy: [{ subject: "maths", pct: 62 }] }, null)).toBeNull()
  })
})
