import { describe, expect, it } from "vitest"
import { deltaChipTitle } from "./SarvamMockTest"

describe("deltaChipTitle explains the delta basis (0815 fire)", () => {
  it("names the mock by name", () => {
    expect(deltaChipTitle({ name: "JEE Mock Test", delta_vs_prev: 1.5 })).toBe("Score change vs the previous mock in JEE Mock Test")
  })
  it("falls back to that mock when unnamed", () => {
    expect(deltaChipTitle({ name: null, delta_vs_prev: -2 })).toBe("Score change vs the previous mock in that mock")
  })
  it("null on rows without a delta", () => {
    expect(deltaChipTitle({ name: "x", delta_vs_prev: null })).toBeNull()
    expect(deltaChipTitle(null)).toBeNull()
    expect(deltaChipTitle({ delta_vs_prev: NaN })).toBeNull()
  })
})
