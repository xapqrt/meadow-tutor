import { describe, expect, it } from "vitest"
import { normalizeDueForecast } from "../src/SarvamDueForecast"

// The due-load adapter: the /dueforecast reply flows through normalizeDueForecast
// before the desk card prints a single bar.
describe("normalizeDueForecast", () => {
  it("keeps a well-formed 7-day forecast and recomputes the total", () => {
    const n = normalizeDueForecast({
      days: ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"],
      counts: [2, 0, 0, 0, 0, 0, 0],
    })
    expect(n).not.toBeNull()
    expect(n!.counts).toEqual([2, 0, 0, 0, 0, 0, 0])
    expect(n!.total).toBe(2)
    expect(n!.days).toHaveLength(7)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeDueForecast({ days: ["2026-12-27"], counts: [1, 2] })).toBeNull()
    expect(normalizeDueForecast({ days: ["bad"], counts: [1] })).toBeNull()
    expect(normalizeDueForecast({ days: ["2026-12-27"], counts: [-1] })).toBeNull()
    expect(normalizeDueForecast(null)).toBeNull()
  })
})
