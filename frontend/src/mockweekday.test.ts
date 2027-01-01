import { describe, it, expect } from "vitest"
import { bestWeekdayLine } from "./SarvamMockTest"

type Row = { name: string | null; score: number | null; max: number | null; weakest_subject: string | null; delta_vs_prev: number | null; date: string | null; minutes: number | null; elapsed_seconds: number | null; missed: never[] ; fastest_qid: string | null; fastest_seconds: number | null; slowest_qid: string | null; slowest_seconds: number | null; subject_acc: never[] }
const row = (score: number, max: number, date: string): Row => ({ name: "JEE Mock Test", score, max, weakest_subject: null, delta_vs_prev: null, date, minutes: null, elapsed_seconds: null, fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null, missed: [], subject_acc: [] })

describe("bestWeekdayLine (queue row: best-weekday line)", () => {
  it("names the worst weekday when it has two mocks and sits well below the mean", () => {
    const tests = [
      row(8, 24, "2026-12-26T10:00:00Z"),
      row(6, 24, "2026-12-19T10:00:00Z"),
      row(18, 24, "2026-12-28T10:00:00Z"),
      row(20, 24, "2026-12-21T10:00:00Z"),
      row(19, 24, "2026-12-29T10:00:00Z"),
      row(20, 24, "2026-12-22T10:00:00Z"),
    ]
    expect(bestWeekdayLine(tests)).toBe("worst on Saturdays: 29% vs 63% average")
  })
  it("renders nothing when the gap is under five points", () => {
    const tests = [
      row(18, 24, "2026-12-26T10:00:00Z"),
      row(17, 24, "2026-12-19T10:00:00Z"),
      row(19, 24, "2026-12-28T10:00:00Z"),
      row(20, 24, "2026-12-21T10:00:00Z"),
    ]
    expect(bestWeekdayLine(tests)).toBe(null)
  })
  it("renders nothing under four scoreable mocks", () => {
    const tests = [row(2, 24, "2026-12-26T10:00:00Z"), row(20, 24, "2026-12-28T10:00:00Z"), row(20, 24, "2026-12-29T10:00:00Z")]
    expect(bestWeekdayLine(tests)).toBe(null)
  })
  it("ignores rows without a usable date, score or max", () => {
    const tests = [
      row(null as unknown as number, 24, "2026-12-26T10:00:00Z"),
      row(8, 0, "2026-12-26T11:00:00Z"),
      row(10, 24, null as unknown as string),
      row(18, 24, "2026-12-28T10:00:00Z"),
      row(20, 24, "2026-12-21T10:00:00Z"),
      row(20, 24, "2026-12-29T10:00:00Z"),
      row(19, 24, "2026-12-22T10:00:00Z"),
    ]
    expect(bestWeekdayLine(tests)).toBe(null)
  })
})
