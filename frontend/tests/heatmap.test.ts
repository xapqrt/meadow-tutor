import { describe, expect, it } from "vitest"
import { normalizeHeatmap } from "../src/SarvamHeatmap"

// The heatmap adapter: {topic: risk} map in, worst-first rows out, junk dropped.
describe("normalizeHeatmap", () => {
  it("sorts worst-first and keeps positive numeric risks", () => {
    const rows = normalizeHeatmap({
      Thermodynamics: 3,
      Kinematics: 1,
      "Modern Physics": 0,
      Optics: 2.5,
    })
    expect(rows).toEqual([
      { topic: "Thermodynamics", risk: 3 },
      { topic: "Optics", risk: 2.5 },
      { topic: "Kinematics", risk: 1 },
    ])
  })

  it("rejects non-object payloads and non-numeric risks", () => {
    expect(normalizeHeatmap(null)).toEqual([])
    expect(normalizeHeatmap("nope")).toEqual([])
    expect(normalizeHeatmap(["Thermodynamics", "Optics"])).toEqual([])
    expect(normalizeHeatmap({ Thermodynamics: "high", Optics: NaN, Kinematics: -2 })).toEqual([])
  })
})
