import { describe, it, expect } from "vitest"
import { composerSummaryLine } from "./SarvamSessionComposer"

const plan = (minutes: number, n: number) => ({ minutes, steps: Array.from({ length: n }, () => ({ minutes: 5 })) })

describe("composerSummaryLine", () => {
  it("names the total minutes and step count when the plan lands", () => {
    expect(composerSummaryLine(plan(40, 6))).toBe("Plan: 40 min across 6 steps")
  })
  it("stays bare without steps", () => {
    expect(composerSummaryLine(plan(40, 0))).toBe(null)
    expect(composerSummaryLine(null)).toBe(null)
  })
})
