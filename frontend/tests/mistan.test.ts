import { describe, expect, it } from "vitest"
import { normalizeMistakeAnalysis } from "../src/SarvamMistakes"

describe("normalizeMistakeAnalysis", () => {
  it("keeps positive by-topic counts and follows worst order", () => {
    const n = normalizeMistakeAnalysis({
      total: 5,
      by_topic: { Optics: 3, Thermo: 2, " ": 1, negative: -4 },
      worst: ["Optics", "Thermo", " "],
    })
    expect(n).not.toBeNull()
    expect(n!.total).toBe(5)
    expect(Object.keys(n!.by_topic).sort()).toEqual(["Optics", "Thermo"])
    expect(n!.worst).toEqual(["Optics", "Thermo"])
  })

  it("rejects non-objects and bad totals", () => {
    expect(normalizeMistakeAnalysis(null)).toBeNull()
    expect(normalizeMistakeAnalysis("no")).toBeNull()
    expect(normalizeMistakeAnalysis({ total: -1 })).toBeNull()
    expect(normalizeMistakeAnalysis({ total: 0, by_topic: {}, worst: [] })!.total).toBe(0)
  })
})
