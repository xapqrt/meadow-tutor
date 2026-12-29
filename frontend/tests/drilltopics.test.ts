import { describe, expect, it } from "vitest"
import { drillTopicChips } from "../src/SarvamDrill"

describe("drillTopicChips", () => {
  it("lists heatmap topics sorted", () => {
    expect(drillTopicChips({ Optics: 25, Kinematics: 2, "Laws of motion": 1 })).toEqual([
      "Kinematics",
      "Laws of motion",
      "Optics",
    ])
  })

  it("returns empty for null, junk, or an empty map", () => {
    expect(drillTopicChips(null)).toEqual([])
    expect(drillTopicChips("junk")).toEqual([])
    expect(drillTopicChips({})).toEqual([])
  })

  it("drops blank names and caps at 8 chips", () => {
    const m: Record<string, number> = { " ": 1 }
    for (let i = 0; i < 12; i++) m["Topic " + i] = i
    const out = drillTopicChips(m)
    expect(out).toHaveLength(8)
    expect(out).not.toContain(" ")
  })
})
