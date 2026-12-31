import { describe, it, expect } from "vitest"
import { busiestGradingDay, type RetentionDay } from "./SarvamRetention"

const d = (date: string, reviews: number): RetentionDay => ({ date, reviews, recalled: 0, accuracy: null })

describe("busiestGradingDay", () => {
  it("names the day with the most gradings", () => {
    const days = [d("2026-12-24", 3), d("2026-12-25", 9), d("2026-12-26", 5)]
    expect(busiestGradingDay(days)?.date).toBe("2026-12-25")
  })
  it("breaks a tie toward the earliest day", () => {
    const days = [d("2026-12-24", 7), d("2026-12-25", 7)]
    expect(busiestGradingDay(days)?.date).toBe("2026-12-24")
  })
  it("names nothing when no gradings exist", () => {
    expect(busiestGradingDay([])).toBeNull()
    expect(busiestGradingDay([d("2026-12-24", 0), d("2026-12-25", 0)])).toBeNull()
  })
})
