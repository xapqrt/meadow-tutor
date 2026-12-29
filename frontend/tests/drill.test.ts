import { describe, expect, it } from "vitest"
import { normalizeDrill, drillTopicFromHash, drillFallbackNote, drillLoopReady } from "../src/SarvamDrill"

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

describe("drillTopicFromHash (card 66)", () => {
  it("parses an encoded topic from the drill hash", () => {
    expect(drillTopicFromHash("#drill-topic=" + encodeURIComponent("Newton's Laws"))).toBe("Newton's Laws")
    expect(drillTopicFromHash("#other=1")).toBeNull()
  })
  it("rejects empty or oversized topics", () => {
    expect(drillTopicFromHash("#drill-topic=")).toBeNull()
    expect(drillTopicFromHash("#drill-topic=" + "x".repeat(121))).toBeNull()
    expect(drillTopicFromHash("")).toBeNull()
  })
})

describe("drillFallbackNote (card 78)", () => {
  it("names the missed topic and hands the reader a real drill", () => {
    expect(drillFallbackNote("chemistry", { topic: "chemistry", cards: [], total: 0 })).toBe(
      'No "chemistry" cards in your deck yet. Drilling your weakest topic instead.'
    )
  })
  it("stays null when the topic has cards or none was named", () => {
    const d = { topic: "Optics", cards: [{ id: "1", topic: "Optics", question: "q", answer: "a" }], total: 1 }
    expect(drillFallbackNote("chemistry", d)).toBeNull()
    expect(drillFallbackNote("", d)).toBeNull()
    expect(drillFallbackNote("chemistry", null)).toBeNull()
  })
})

describe("drillLoopReady (card 81)", () => {
  it("fires only once the last card is revealed", () => {
    expect(drillLoopReady(2, 3, true)).toBe(true)
    expect(drillLoopReady(1, 3, true)).toBe(false)
    expect(drillLoopReady(2, 3, false)).toBe(false)
    expect(drillLoopReady(0, 0, true)).toBe(false)
    expect(drillLoopReady(3, 5, true)).toBe(false)
    expect(drillLoopReady(4, 5, true)).toBe(true)
  })
})
