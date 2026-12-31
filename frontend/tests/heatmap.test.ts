import { describe, expect, it } from "vitest"
import { heatBucket, heatRowLabel, normalizeHeatmap } from "../src/SarvamHeatmap"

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

describe("heatBucket", () => {
  it("bands by share of the top risk", () => {
    expect(heatBucket(3, 3)).toBe("hot")
    expect(heatBucket(2.1, 3)).toBe("hot")
    expect(heatBucket(1.5, 3)).toBe("warm")
    expect(heatBucket(1, 3)).toBe("warm")
    expect(heatBucket(0.9, 3)).toBe("cool")
  })

  it("stays cool on junk input", () => {
    expect(heatBucket(5, 0)).toBe("cool")
    expect(heatBucket(-1, 3)).toBe("cool")
    expect(heatBucket(NaN, 3)).toBe("cool")
  })
})

describe("heatRowLabel", () => {
  it("names the score on the weakest row and stays silent elsewhere", () => {
    expect(heatRowLabel("Thermodynamics", 3, true)).toBe("Weakest topic Thermodynamics, risk score 3")
    expect(heatRowLabel("Optics", 2.5, false)).toBeUndefined()
  })
})
