import { describe, expect, it } from "vitest"
import { weakestTopic } from "./SarvamBossBattle"

describe("weakestTopic", () => {
  it("names the most-missed topic with its count", () => {
    expect(weakestTopic(["Optics", "Kinematics", "Optics"])).toEqual({ topic: "Optics", misses: 2 })
  })
  it("breaks ties by the latest miss", () => {
    expect(weakestTopic(["Optics", "Kinematics"])).toEqual({ topic: "Kinematics", misses: 1 })
  })
  it("stays null when nothing was missed", () => {
    expect(weakestTopic([])).toBe(null)
  })
})
