import { describe, expect, it } from "vitest"
import { composeSession, cramDaysPhrase, planReviewMinutes } from "../src/SarvamSessionComposer"
import type { HeatRow } from "../src/SarvamHeatmap"

const row = (topic: string, risk: number): HeatRow => ({ topic, risk })
const planStep = (kind: string, minutes: number) => ({ kind, minutes, text: kind })

describe("planReviewMinutes", () => {
  it("picks the planner's review step minutes", () => {
    expect(planReviewMinutes([planStep("review", 12), planStep("learn", 20)])).toBe(12)
    expect(planReviewMinutes([planStep("learn", 20)])).toBe(0)
  })
})

describe("composeSession", () => {
  it("returns an empty plan with full spare when there are no heatmap rows and no reviews", () => {
    expect(composeSession([], 40)).toEqual({ minutes: 40, steps: [], spare: 40 })
  })
  it("clamps minutes into the 10..180 range", () => {
    expect(composeSession([row("Kinematics", 5)], 5).minutes).toBe(10)
    expect(composeSession([row("Kinematics", 5)], 500).minutes).toBe(180)
  })
  it("puts due reviews first, then the weakest topic", () => {
    const p = composeSession([row("Easy topic", 1), row("Rough topic", 9)], 40, 12)
    expect(p.steps[0]).toEqual({ topic: "due reviews", kind: "review", minutes: 12 })
    expect(p.steps[1].topic).toBe("Rough topic")
    expect(p.steps[1].kind).toBe("recall")
  })
  it("returns only the review step plus spare when there are no heatmap rows", () => {
    const p = composeSession([], 40, 12)
    expect(p.steps).toEqual([{ topic: "due reviews", kind: "review", minutes: 12 }])
    expect(p.spare).toBe(28)
  })
  it("caps review minutes at 30% of the session when the planner ask is larger", () => {
    const p = composeSession([row("A", 5)], 10, 12)
    expect(p.steps[0]).toEqual({ topic: "due reviews", kind: "review", minutes: 3 })
    expect(p.steps.reduce((a, s) => a + s.minutes, 0)).toBe(10)
  })
  it("keeps recall -> practice -> teach order and the total sums to the session", () => {
    const p = composeSession([row("Easy topic", 1), row("Rough topic", 9)], 40, 8)
    const kinds = p.steps.filter((s) => s.topic === "Rough topic").map((s) => s.kind)
    expect(kinds).toEqual(["recall", "practice", "teach"])
    const sum = p.steps.reduce((a, s) => a + s.minutes, 0)
    expect(sum).toBe(p.minutes)
  })
  it("skips the teach-back step on small budgets instead of going below 2 minutes", () => {
    const p = composeSession([row("A", 5), row("B", 4), row("C", 3), row("D", 2), row("E", 1)], 30)
    for (const s of p.steps) {
      expect(s.minutes).toBeGreaterThanOrEqual(2)
      expect(s.kind === "teach" ? s.minutes >= 2 : true).toBe(true)
    }
  })
  it("reports where folded spare went so the composer can show it", () => {
    const p = composeSession([row("Optics", 9), row("Easy topic", 1)], 40)
    expect(p.spare).toBe(0)
    expect(p.folded).toBeGreaterThan(0)
    expect(p.folded_topic).toBe("Optics")
    const sum = p.steps.reduce((a, s) => a + s.minutes, 0)
    expect(sum).toBe(p.minutes)
  })
  it("leaves folded fields undefined on the review-only path", () => {
    const p = composeSession([], 40, 12)
    expect(p.spare).toBe(28)
    expect(p.folded).toBeUndefined()
    expect(p.folded_topic).toBeUndefined()
  })
  it("dumps spare minutes onto the top step and reports no spare when fully spent", () => {
    const p = composeSession([row("A", 9), row("B", 1)], 25)
    expect(p.steps[0].minutes).toBeGreaterThan(p.steps[1].minutes)
    const sum = p.steps.reduce((a, s) => a + s.minutes, 0)
    expect(sum).toBe(p.minutes)
  })
})

describe("cramDaysPhrase", () => {
  it("reads today, 1 day and many days correctly", () => {
    expect(cramDaysPhrase(0)).toBe("today")
    expect(cramDaysPhrase(1)).toBe("in 1 day")
    expect(cramDaysPhrase(6)).toBe("in 6 days")
  })
})
