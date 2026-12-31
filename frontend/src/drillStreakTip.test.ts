import { describe, it, expect } from "vitest"
import { drillStreakTip } from "./SarvamDrill"

describe("drillStreakTip", () => {
  it("explains the streak count and the record when one exists", () => {
    expect(drillStreakTip(6)).toBe("Correct answers in a row this drill; a miss resets the count. Record: best run ever, saved on this device.")
  })
  it("drops the record sentence before a record exists", () => {
    expect(drillStreakTip(1)).toBe("Correct answers in a row this drill; a miss resets the count.")
  })
})
