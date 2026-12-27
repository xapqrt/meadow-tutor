import { describe, expect, it } from "vitest"
import { normalizeTrouble } from "../src/SarvamTrouble"

// The trouble adapter feeds the leech rows on the desk.
describe("normalizeTrouble", () => {
  it("keeps well-formed cards and totals lapses", () => {
    const n = normalizeTrouble({ cards: [
      { key: "K::q1", topic: "Optics", question: "why?", lapses: 3, reviews: 5 },
      { key: "K::q2", topic: "Kinematics", question: "how?", lapses: 1, reviews: 2 },
    ], lapses: 4 })
    expect(n).not.toBeNull()
    expect(n && n.cards[0].lapses).toBe(3)
    expect(n && n.lapses).toBe(4)
  })

  it("drops malformed rows and rejects bad ranges", () => {
    expect(normalizeTrouble({ cards: [{ key: "K::q", topic: "T", question: "?", lapses: 0, reviews: 3 }], lapses: 0 })).toEqual({ cards: [], lapses: 0 })
    expect(normalizeTrouble({ cards: [{ key: "K::q", topic: "T", question: "?", lapses: 4, reviews: 2 }], lapses: 4 })).toEqual({ cards: [], lapses: 4 })
    expect(normalizeTrouble({ cards: "junk", lapses: 1 })).toBeNull()
    expect(normalizeTrouble(null)).toBeNull()
  })
})
