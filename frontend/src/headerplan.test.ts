import { describe, it, expect } from "vitest"
import { headerPlanLine } from "./headerplan"
import type { SessionPlan } from "./api"

const plan = (steps: number, spare = 0, minutes = 40): SessionPlan => ({
  minutes,
  spare,
  steps: Array.from({ length: steps }, (_, i) => ({ kind: "learn" as const, minutes: 10, text: `step ${i + 1}` })),
})

describe("headerPlanLine", () => {
  it("summarises steps and spare", () => {
    expect(headerPlanLine(plan(3, 5))).toBe("40 min plan: 3 steps + 5 min spare")
  })
  it("handles a single step and no spare", () => {
    expect(headerPlanLine(plan(1, 0))).toBe("40 min plan: 1 step")
  })
  it("is null with no plan or an empty plan", () => {
    expect(headerPlanLine(null)).toBeNull()
    expect(headerPlanLine(undefined)).toBeNull()
    expect(headerPlanLine(plan(0, 0))).toBeNull()
  })
})
