import { describe, it, expect } from "vitest"
import { mockHistorySummaryFrags, mockHistorySummaryLine, type MTHistory } from "./SarvamMockTest"

const t = (name: string | null, score: number | null, delta_vs_prev: number | null, date: string | null): MTHistory["tests"][number] => ({
  name, score, max: 24, weakest_subject: null, delta_vs_prev, date,
  minutes: null, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null,
  slowest_qid: null, slowest_seconds: null, missed: [], subject_acc: [],
})

const hist: MTHistory = {
  count: 4,
  chronic_weakest: "chemistry",
  chronic_weakest_count: 2,
  trend: "up",
  subject_accuracy: [],
  tests: [
    t("Mock A", 8, null, "2026-12-23"),
    t("Mock B", 10, null, "2026-12-29"),
    t("Mock C", 9, null, "2026-12-30"),
    t("Mock D", 12, null, "2026-12-31"),
  ],
}

describe("mockHistorySummaryLine", () => {
  it("joins every fragment with separators, no glue between trend/best/median", () => {
    const line = mockHistorySummaryLine(hist, hist.tests[3], 1, 12)
    expect(line).not.toBeNull()
    expect(line!.startsWith("Mock history: 4 logged, chronic weakest chemistry (2 of 4 mocks), trend ")).toBe(true)
    expect(line).not.toMatch(/mocksbest/)
    expect(line).not.toMatch(/%median/)
    expect(line).toMatch(/, best \d+(\.\d+)?%/)
    expect(line).toMatch(/, median \d+(\.\d+)?%/)
    expect(line).toMatch(/\. Last: 12\/24/)
    expect(line).toMatch(/, up 1\.0 from prev/)
    expect(line).toMatch(/, Biggest jump: \+3 pts, Mock D vs Mock C/)
    expect(line).toMatch(/, worst on Wednesdays: \d+% vs \d+% average/)
    expect(line!.endsWith(", best 12")).toBe(true)
  })
  it("stays null without history or a last mock", () => {
    expect(mockHistorySummaryLine(null, null, null, null)).toBeNull()
    expect(mockHistorySummaryLine({ ...hist, count: 0 }, null, null, null)).toBeNull()
  })
  it("fragments carry classes and titles for the styled spans", () => {
    const frags = mockHistorySummaryFrags(hist, hist.tests[3], 1, 12)
    expect(frags.find((f) => f.cls === "mock-best")?.text.startsWith(", best ")).toBe(true)
    expect(frags.find((f) => f.cls === "mock-med-score")?.text.startsWith(", median ")).toBe(true)
    expect(frags.find((f) => f.cls === "mock-swing")?.text.startsWith(", ")).toBe(true)
  })
})
