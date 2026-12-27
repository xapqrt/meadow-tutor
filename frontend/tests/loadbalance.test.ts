import { describe, expect, it } from "vitest"
import { normalizeLBPlan } from "../src/SarvamLoadBalance"

describe("normalizeLBPlan", () => {
  it("accepts a well-formed plan and enforces sum == budget", () => {
    const p = normalizeLBPlan({
      allocations: [
        { topic: "Optics", minutes: 30, exam_days: 40, weakness: 4 },
        { topic: "Chem", minutes: 15, exam_days: 40, weakness: 2 },
      ],
      total: 45,
      exam_days: 40,
    })
    expect(p && p.allocations.length).toBe(2)
    expect(p && p.total).toBe(45)
    expect(p && p.exam_days).toBe(40)
  })
  it("rejects a plan that does not spend the budget", () => {
    const p = normalizeLBPlan({ allocations: [{ topic: "A", minutes: 10 }], total: 45, exam_days: 30 })
    expect(p).toBeNull()
  })
  it("accepts an empty plan (no topics yet)", () => {
    const p = normalizeLBPlan({ allocations: [], total: 45, exam_days: 30 })
    expect(p && p.allocations.length).toBe(0)
  })
})
