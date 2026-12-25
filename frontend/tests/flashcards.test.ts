import { describe, expect, it } from "vitest"
import { normalizeDeck } from "../src/SarvamFlashcards"

// The deck adapter: mock and live Sarvam replies flow through this same
// path, so junk shapes must degrade to null, never a crash.
const good = {
  topic: "Thermodynamics",
  cards: [{ question: "State the first law.", answer: "Energy is conserved." }],
}

describe("normalizeDeck", () => {
  it("maps a good shape", () => {
    expect(normalizeDeck(good)).toEqual({ topic: "Thermodynamics", cards: [{ question: good.cards[0].question, answer: good.cards[0].answer }] })
  })

  it("rejects junk shapes", () => {
    expect(normalizeDeck(null)).toBe(null)
    expect(normalizeDeck({})).toBe(null)
    expect(normalizeDeck({ topic: "T", cards: "no" })).toBe(null)
    expect(normalizeDeck({ topic: "T", cards: [] })).toBe(null)
    expect(normalizeDeck({ topic: "T", cards: [{ question: "q" }] })).toBe(null)
    expect(normalizeDeck({ topic: "T", cards: [{ question: "q", answer: 3 }] })).toBe(null)
  })
})
