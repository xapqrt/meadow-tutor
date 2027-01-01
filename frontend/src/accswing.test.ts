import { describe, it, expect } from "vitest"
import { accuracySwingLine } from "./SarvamMockTest"

const t = (name: string | null, subject_acc: { subject: string; pct: number }[]) => ({ name, score: 1, max: 2, weakest_subject: null, delta_vs_prev: null, date: null, minutes: null, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null, missed: [], subject_acc })

describe("accuracySwingLine", () => {
  it("names the biggest signed per-subject swing from the first mock to the latest", () => {
    const tests = [
      t("Mock 1", [{ subject: "maths", pct: 40 }, { subject: "physics", pct: 60 }]),
      t("Mock 2", [{ subject: "maths", pct: 44 }, { subject: "physics", pct: 70 }]),
      t("Mock 3", [{ subject: "maths", pct: 68 }, { subject: "physics", pct: 55 }]),
    ]
    expect(accuracySwingLine(tests)).toBe("Biggest swing since the first logged mock: maths +28.0 pct pts (Mock 1 -> Mock 3)")
  })
  it("renders a negative swing with its sign when the drop is the biggest move", () => {
    const tests = [
      t("Mock 1", [{ subject: "maths", pct: 70 }, { subject: "physics", pct: 60 }]),
      t("Mock 2", [{ subject: "maths", pct: 65 }, { subject: "physics", pct: 25 }]),
    ]
    expect(accuracySwingLine(tests)).toBe("Biggest swing since the first logged mock: physics -35.0 pct pts (Mock 1 -> Mock 2)")
  })
  it("hides when every first-to-last swing is 0 (a zero swing is not a swing to name)", () => {
    const tests = [
      t("Mock 1", [{ subject: "maths", pct: 40 }, { subject: "chemistry", pct: 50 }]),
      t("Mock 2", [{ subject: "maths", pct: 52 }, { subject: "chemistry", pct: 44 }]),
      t("Mock 3", [{ subject: "maths", pct: 40 }, { subject: "chemistry", pct: 50 }]),
    ]
    expect(accuracySwingLine(tests)).toBeNull()
  })
  it("hides a swing that would display as +0.0 (abs delta < 0.05)", () => {
    const tests = [
      t("Mock 1", [{ subject: "maths", pct: 40 }]),
      t("Mock 2", [{ subject: "maths", pct: 40.04 }]),
    ]
    expect(accuracySwingLine(tests)).toBeNull()
  })
  it("null under two mocks, no overlap, or missing accuracy rows", () => {
    expect(accuracySwingLine(null)).toBeNull()
    expect(accuracySwingLine([t("Only", [{ subject: "maths", pct: 40 }])])).toBeNull()
    expect(accuracySwingLine([t("A", [{ subject: "maths", pct: 40 }]), t("B", [{ subject: "physics", pct: 60 }])])).toBeNull()
    expect(accuracySwingLine([t("A", []), t("B", [])])).toBeNull()
  })
})
