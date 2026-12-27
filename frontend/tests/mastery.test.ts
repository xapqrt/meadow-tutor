import { describe, expect, it } from "vitest"
import { normalizeMastery } from "../src/SarvamMastery"

// The mastery adapter feeds the deck-shape card on the desk.
describe("normalizeMastery", () => {
  it("keeps a well-formed mix", () => {
    const n = normalizeMastery({ total: 4, stages: { new: 2, learning: 1, young: 1, mature: 0 } })
    expect(n).not.toBeNull()
    expect(n && n.stages.new).toBe(2)
    expect(n && n.total).toBe(4)
  })

  it("rejects bad shapes", () => {
    expect(normalizeMastery({ total: 1, stages: { new: -1, learning: 0, young: 0, mature: 0 } })).toBeNull()
    expect(normalizeMastery({ total: 1, stages: { new: "2" } })).toBeNull()
    expect(normalizeMastery({ total: 1 })).toBeNull()
    expect(normalizeMastery({ total: -1, stages: {} })).toBeNull()
    expect(normalizeMastery(null)).toBeNull()
  })
})
