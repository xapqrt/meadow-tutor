import { describe, expect, it } from "vitest"
import { normalizeMistakeReplay } from "./SarvamMistakeReplay"

const good = { cards: [{ key: "Optics::q", topic: "Optics", question: "Snell?", answer: "n1 sin i = n2 sin r", lapsed_at: "2026-12-27T05:00:00+00:00", lapses: 2, reviews: 5 }], total: 1, last_lapse: "2026-12-27T05:00:00+00:00" }

describe("normalizeMistakeReplay", () => {
  it("accepts a well-formed payload", () => {
    const n = normalizeMistakeReplay(good)
    expect(n?.total).toBe(1)
    expect(n?.cards[0].answer).toContain("sin")
    expect(n?.cards[0].lapses).toBe(2)
  })
  it("rejects junk", () => {
    expect(normalizeMistakeReplay(null)).toBeNull()
    expect(normalizeMistakeReplay("x")).toBeNull()
    expect(normalizeMistakeReplay({ total: 1, cards: [{}] })).toBeNull()
    expect(normalizeMistakeReplay({ cards: [] })).toBeNull()
  })
})
