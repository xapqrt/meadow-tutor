import { describe, it, expect } from "vitest"
import { mockHistoryPaceText, normalizeMockHistory, paceChipTitle } from "./SarvamMockTest"

const hist = (extra: Record<string, unknown>) =>
  normalizeMockHistory({ count: 1, tests: [{ name: "JEE Mock Test", score: 12, max: 24, weakest_subject: null, delta_vs_prev: null, date: "2026-12-30T10:00:00+00:00", missed: [], subject_acc: [], minutes: 45, elapsed_seconds: 600, ...extra }] })!

describe("mockHistoryPaceText", () => {
  it("shows the minutes-used tag when elapsed is stored", () => {
    expect(mockHistoryPaceText(hist({}).tests[0])).toBe("finished in 10 of 45 min")
  })

  it("stays blank on old rows without elapsed", () => {
    expect(mockHistoryPaceText(hist({ elapsed_seconds: null }).tests[0])).toBeNull()
    expect(mockHistoryPaceText(hist({ minutes: null }).tests[0])).toBeNull()
  })
})

describe("normalizeMockHistory pacing fields", () => {
  it("parses minutes and elapsed_seconds", () => {
    expect(hist({}).tests[0].minutes).toBe(45)
    expect(hist({}).tests[0].elapsed_seconds).toBe(600)
  })

  it("leaves them null on junk or zero", () => {
    expect(hist({ elapsed_seconds: 0 }).tests[0].elapsed_seconds).toBeNull()
    expect(hist({ minutes: "x" }).tests[0].minutes).toBeNull()
  })
})

describe("paceChipTitle explains the pace window (0730 fire)", () => {
  it("names budget, used minutes and percent", () => {
    expect(paceChipTitle({ elapsed_seconds: 600, minutes: 45 })).toBe("Used 10 of the 45 min budget (22%), timed from that mock own submit capture")
  })
  it("caps the percent and stays null-safe", () => {
    expect(paceChipTitle({ elapsed_seconds: 3000, minutes: 45 })).toContain("(100%)")
    expect(paceChipTitle({ elapsed_seconds: null, minutes: 45 })).toBeNull()
    expect(paceChipTitle({ elapsed_seconds: 600, minutes: null })).toBeNull()
  })
})
