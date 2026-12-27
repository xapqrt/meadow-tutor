import { describe, expect, it } from "vitest"
import { normalizePaceForecast } from "../src/SarvamPaceForecast"

const good = {
  days: 2,
  capacity: 10,
  capacity_default: false,
  backlog_start: 3,
  end_backlog: 0,
  catch_up_date: "2026-12-27",
  projections: [
    { date: "2026-12-27", due: 3, done: 3, backlog: 0 },
    { date: "2026-12-28", due: 0, done: 0, backlog: 0 },
  ],
}

describe("normalizePaceForecast", () => {
  it("accepts a well-formed payload", () => {
    const p = normalizePaceForecast(good)
    expect(p).not.toBeNull()
    expect(p!.projections).toHaveLength(2)
    expect(p!.capacityDefault).toBe(false)
  })

  it("rejects malformed shapes", () => {
    expect(normalizePaceForecast(null)).toBeNull()
    expect(normalizePaceForecast({ ...good, projections: good.projections.slice(0, 1) })).toBeNull()
    expect(normalizePaceForecast({ ...good, backlog_start: -1 })).toBeNull()
    expect(normalizePaceForecast({ ...good, catch_up_date: "soon" })).toBeNull()
    expect(normalizePaceForecast({ ...good, projections: [{ date: "bad", due: 1, done: 1, backlog: 0 }] })).toBeNull()
  })
})
