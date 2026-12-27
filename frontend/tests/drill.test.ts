import { describe, expect, it } from "vitest"
import { normalizeDrill } from "../src/SarvamDrill"

// The drill adapter feeds the weakest-topic practice card on the desk.
describe("normalizeDrill", () => {
  it("keeps well-formed cards and totals", () => {
    const n = normalizeDrill({ topic: "Optics", total: 2, cards: [
      { id: "Optics::q1", topic: "Optics", question: "q?", answer: "a" },
    ] })
    expect(n).not.toBeNull()
    expect(n && n.cards[0].id).toBe("Optics::q1")
    expect(n && n.total).toBe(2)
  })

  it("drops malformed rows and rejects bad shapes", () => {
    expect(normalizeDrill({ topic: "T", total: 2, cards: [{ id: "" }] })).toEqual({ topic: "T", cards: [], total: 2, cram: false })
    expect(normalizeDrill({ topic: "T", total: 1, cards: [{}, {}, {}] })).toEqual({ topic: "T", cards: [], total: 1, cram: false })
    expect(normalizeDrill({ topic: 5, total: 1, cards: [] })).toBeNull()
    expect(normalizeDrill({ topic: "T", total: -1, cards: [] })).toBeNull()
    expect(normalizeDrill({ topic: "T", total: 3, cards: [] })).toEqual({ topic: "T", cards: [], total: 3, cram: false })
    expect(normalizeDrill({ topic: "T", total: 1, cram: true, cards: [{ id: "a", topic: "T", question: "q", answer: "x" }] })).toEqual({ topic: "T", cards: [{ id: "a", topic: "T", question: "q", answer: "x" }], total: 1, cram: true })
    expect(normalizeDrill(null)).toBeNull()
  })
})
