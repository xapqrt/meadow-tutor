import { describe, expect, it } from "vitest"
import { normalizeRunRate } from "./SarvamRunRate"

const good = { required_daily: 4, current_daily: 0.3, verdict: "behind", shortfall: 111, note: "cards still unseen by exam day", exam_days: 30, cards_seen: 5, cards_last_week: 2, target_cards: 100 }

describe("normalizeRunRate", () => {
  it("accepts a well-formed payload", () => {
    const n = normalizeRunRate(good)
    expect(n?.required_daily).toBe(4)
    expect(n?.current_daily).toBe(0.3)
    expect(n?.verdict).toBe("behind")
    expect(n?.shortfall).toBe(111)
  })
  it("accepts a null required_daily and rejects junk", () => {
    expect(normalizeRunRate({ ...good, required_daily: null })?.required_daily).toBeNull()
    expect(normalizeRunRate(null)).toBeNull()
    expect(normalizeRunRate({ ...good, verdict: "maybe" })).toBeNull()
    expect(normalizeRunRate({ ...good, shortfall: -1 })).toBeNull()
  })
})
