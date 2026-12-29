import { describe, expect, it } from "vitest"
import { normalizeMockStreak, mockStreakText } from "./mockstreak"

const h = (dates: (string | undefined)[]) => ({ tests: dates.map((date) => ({ date, score: 5 })) })

describe("normalizeMockStreak", () => {
  it("is null on empty or shapeless history", () => {
    expect(normalizeMockStreak(null)).toBeNull()
    expect(normalizeMockStreak({})).toBeNull()
    expect(normalizeMockStreak({ tests: [] })).toBeNull()
    expect(normalizeMockStreak(h([undefined, undefined]))).toBeNull()
  })
  it("counts a single day once", () => {
    const s = normalizeMockStreak(h(["2026-12-29T10:00:00"]))
    expect(s).toEqual({ days: 1 })
    expect(mockStreakText(s)).toBe("1-day mock streak")
  })
  it("counts consecutive days and ignores same-day dupes", () => {
    const s = normalizeMockStreak(h(["2026-12-27", "2026-12-28T09:00", "2026-12-28T18:00", "2026-12-29"]))
    expect(s).toEqual({ days: 3 })
    expect(mockStreakText(s)).toBe("3-day mock streak")
  })
  it("a gap breaks the streak and keeps the tail", () => {
    const s = normalizeMockStreak(h(["2026-12-25", "2026-12-26", "2026-12-28", "2026-12-29"]))
    expect(s).toEqual({ days: 2 })
  })
  it("hides the chip at zero streak", () => {
    expect(mockStreakText(null)).toBeNull()
  })
})
