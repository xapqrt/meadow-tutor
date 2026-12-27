import { describe, expect, it } from "vitest"
import { normalizeRetention } from "../src/SarvamRetention"

// The retention adapter feeds the daily recall strip on the desk.
describe("normalizeRetention", () => {
  it("keeps well-formed days and totals reviews", () => {
    const n = normalizeRetention({ days: [
      { date: "2026-12-21", reviews: 0, recalled: 0, accuracy: null },
      { date: "2026-12-27", reviews: 4, recalled: 3, accuracy: 75 },
    ], reviews: 4 })
    expect(n).not.toBeNull()
    expect(n && n.days[1].accuracy).toBe(75)
    expect(n && n.reviews).toBe(4)
  })

  it("drops malformed rows and rejects bad ranges", () => {
    expect(normalizeRetention({ days: [{ date: "junk", reviews: 1, recalled: 1, accuracy: 100 }], reviews: 1 })).toEqual({ days: [], reviews: 1 })
    expect(normalizeRetention({ days: [{ date: "2026-12-27", reviews: 2, recalled: 5, accuracy: 100 }], reviews: 2 })).toEqual({ days: [], reviews: 2 })
    expect(normalizeRetention({ days: "junk", reviews: 1 })).toBeNull()
    expect(normalizeRetention(null)).toBeNull()
  })
})
