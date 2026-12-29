import { describe, expect, it } from "vitest"
import { drillStreakNext } from "../src/SarvamDrill"

describe("drill answer streak", () => {
  it("counts consecutive got-its", () => {
    expect(drillStreakNext(0, true)).toBe(1)
    expect(drillStreakNext(4, true)).toBe(5)
  })
  it("resets to zero on a miss", () => {
    expect(drillStreakNext(4, false)).toBe(0)
  })
})
