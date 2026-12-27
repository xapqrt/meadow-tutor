import { describe, expect, it } from "vitest"
import { normalizeNextUp } from "../src/SarvamNextUp"

describe("normalizeNextUp", () => {
  it("accepts a well-formed payload", () => {
    const n = normalizeNextUp({
      cards: [
        { id: "Optics::q1", topic: "Optics", question: "q1", due: "2026-12-25T10:00:00+00:00", overdue: true },
        { id: "Optics::q2", topic: "Optics", question: "q2", due: "2026-12-28T10:00:00+00:00", overdue: false },
      ],
      total: 2,
    })
    expect(n && n.cards.length).toBe(2)
    expect(n && n.cards[0].overdue).toBe(true)
    expect(n && n.total).toBe(2)
  })

  it("rejects malformed payloads", () => {
    expect(normalizeNextUp(null)).toBeNull()
    expect(normalizeNextUp({ cards: "no", total: 1 })).toBeNull()
    expect(normalizeNextUp({ cards: [{ id: "x", question: "q", due: "", overdue: false }], total: 1 })).toBeNull()
    expect(normalizeNextUp({ cards: [], total: -1 })).toBeNull()
  })
})
