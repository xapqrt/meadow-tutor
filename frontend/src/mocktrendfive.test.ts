import { describe, expect, it } from "vitest"
import { mockTrendAcrossFive } from "./SarvamMockTest"

function t(score: number, max: number) {
  return { name: null, score, max, weakest_subject: null, delta_vs_prev: null, date: null, minutes: null, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null, missed: [], subject_acc: [] }
}

describe("mockTrendAcrossFive", () => {
  it("names up with the point delta across the last five", () => {
    const tests = [t(40, 100), t(45, 100), t(50, 100), t(55, 100), t(60, 100), t(62, 100)]
    expect(mockTrendAcrossFive(tests)).toBe("up 17.0 pts")
  })

  it("names down when the newest of the five is lower", () => {
    const tests = [t(70, 100), t(60, 100)]
    expect(mockTrendAcrossFive(tests)).toBe("down 10.0 pts")
  })

  it("says flat within rounding of zero", () => {
    const tests = [t(50, 100), t(50, 100)]
    expect(mockTrendAcrossFive(tests)).toBe("flat")
  })

  it("falls back to null under two scored mocks", () => {
    expect(mockTrendAcrossFive([t(50, 100)])).toBe(null)
    expect(mockTrendAcrossFive([])).toBe(null)
  })
})
