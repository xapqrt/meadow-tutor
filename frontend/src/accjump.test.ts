import { describe, it, expect } from "vitest"
import { accuracyJumpLine } from "./SarvamMockTest"

const t = (name: string | null, subject_acc: { subject: string; pct: number }[]) => ({ name, score: 1, max: 2, weakest_subject: null, delta_vs_prev: null, date: null, minutes: null, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null, missed: [], subject_acc })

describe("accuracyJumpLine", () => {
  it("names the biggest positive per-subject jump between consecutive mocks", () => {
    const tests = [
      t("Mock 1", [{ subject: "maths", pct: 40 }, { subject: "physics", pct: 50 }]),
      t("Mock 2", [{ subject: "maths", pct: 52 }, { subject: "physics", pct: 58 }]),
    ]
    expect(accuracyJumpLine(tests)).toBe("Biggest accuracy jump: maths +12.0 pct pts (Mock 1 -> Mock 2)")
  })
  it("keeps only jumps, never drops, across the whole history", () => {
    const tests = [
      t("Mock 1", [{ subject: "maths", pct: 80 }]),
      t("Mock 2", [{ subject: "maths", pct: 30 }]),
      t("Mock 3", [{ subject: "maths", pct: 45 }]),
    ]
    expect(accuracyJumpLine(tests)).toBe("Biggest accuracy jump: maths +15.0 pct pts (Mock 2 -> Mock 3)")
  })
  it("null under two mocks, one mock, or no per-mock accuracy", () => {
    expect(accuracyJumpLine(null)).toBeNull()
    expect(accuracyJumpLine([t("Only", [{ subject: "maths", pct: 40 }])])).toBeNull()
    expect(accuracyJumpLine([t("A", []), t("B", [])])).toBeNull()
    expect(accuracyJumpLine([t("A", [{ subject: "maths", pct: 40 }]), t("B", [{ subject: "physics", pct: 60 }])])).toBeNull()
  })
})
