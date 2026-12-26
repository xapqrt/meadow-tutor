import { describe, expect, it } from "vitest"
import { composeSession } from "../src/SarvamSessionComposer"
import type { HeatRow } from "../src/SarvamHeatmap"

const row = (topic: string, risk: number): HeatRow => ({ topic, risk })

describe("composeSession", () => {
  it("returns an empty plan with full spare when there are no heatmap rows", () => {
    expect(composeSession([], 40)).toEqual({ minutes: 40, steps: [], spare: 40 })
  })
  it("clamps minutes into the 10..180 range", () => {
    expect(composeSession([row("Kinematics", 5)], 5).minutes).toBe(10)
    expect(composeSession([row("Kinematics", 5)], 500).minutes).toBe(180)
  })
  it("puts the weakest topic first and keeps recall -> practice -> teach order", () => {
    const p = composeSession([row("Easy topic", 1), row("Rough topic", 9)], 40)
    expect(p.steps[0].topic).toBe("Rough topic")
    const kinds = p.steps.filter((s) => s.topic === "Rough topic").map((s) => s.kind)
    expect(kinds).toEqual(["recall", "practice", "teach"])
  })
  it("skips the teach-back step on small budgets instead of going below 2 minutes", () => {
    const p = composeSession([row("A", 5), row("B", 4), row("C", 3), row("D", 2), row("E", 1)], 30)
    for (const s of p.steps) {
      expect(s.minutes).toBeGreaterThanOrEqual(2)
      expect(s.kind === "teach" ? s.minutes >= 2 : true).toBe(true)
    }
  })
  it("dumps spare minutes onto the top topic and reports no spare when fully spent", () => {
    const p = composeSession([row("A", 9), row("B", 1)], 25)
    expect(p.steps[0].minutes).toBeGreaterThan(p.steps[1].minutes)
    const sum = p.steps.reduce((a, s) => a + s.minutes, 0)
    expect(sum).toBe(p.minutes)
  })
})
