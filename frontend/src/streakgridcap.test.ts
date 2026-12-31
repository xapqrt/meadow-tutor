import { describe, expect, it } from "vitest"
import { longestRunFromCells, streakGridCap } from "./SarvamStreak"

describe("longestRunFromCells", () => {
  it("counts the longest consecutive active run", () => {
    expect(longestRunFromCells([{ active: true }, { active: true }, { active: false }, { active: true }])).toBe(2)
  })
  it("is 0 when nothing is active in the window", () => {
    expect(longestRunFromCells([{ active: false }, { active: false }])).toBe(0)
  })
})

describe("streakGridCap", () => {
  it("names longest run and current streak together", () => {
    expect(streakGridCap(9, 3, 2)).toBe("Last 28 days: 9 active, longest run 3 days, now 2 in a row")
  })
  it("omits current when the streak card did not load", () => {
    expect(streakGridCap(0, 0, null)).toBe("Last 28 days: 0 active")
  })
})
