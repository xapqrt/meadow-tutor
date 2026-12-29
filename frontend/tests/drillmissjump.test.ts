import { describe, expect, it } from "vitest"
import { drillMissJumpSelector, drillMissFlagNext } from "../src/SarvamDrill"

// Card 90: after a Missed grade the drill offers the jump to the postmortem
// answer-diff block, or to the mock-test card when no diff is rendered yet.
describe("drillMissJumpSelector", () => {
  it("targets the answer-diff block when one is rendered", () => {
    expect(drillMissJumpSelector(true)).toBe(".mock-diff")
  })

  it("falls back to the mock-test card when no diff is rendered", () => {
    expect(drillMissJumpSelector(false)).toBe('[data-shot="mock-test"]')
  })
})

describe("drillMissFlagNext", () => {
  it("arms on a miss and clears on a got", () => {
    expect(drillMissFlagNext(false)).toBe(true)
    expect(drillMissFlagNext(true)).toBe(false)
  })
})
