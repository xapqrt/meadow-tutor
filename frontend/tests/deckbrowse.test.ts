import { describe, expect, it } from "vitest"
import { normalizeDeckBrowse, previewNote } from "../src/SarvamDeckBrowser"

describe("normalizeDeckBrowse", () => {
  it("keeps a non-empty note preview", () => {
    const n = normalizeDeckBrowse({
      cards: [{ key: "k", topic: "T", question: "q", note: "from your notes: thin lens", due: "d", interval_days: 0, reps: 0, lapses: 0 }],
      total: 1, showing: 1, topics: [],
    })
    expect(n!.cards[0].note).toBe("from your notes: thin lens")
  })

  it("keeps a well-formed listing", () => {
    const n = normalizeDeckBrowse({
      cards: [{ key: "Optics::lens?", topic: "Optics", question: "lens?", due: "2026-12-27T10:00:00+00:00", interval_days: 0, reps: 1, lapses: 1 }],
      total: 1,
      showing: 1,
      topics: ["Optics"],
    })
    expect(n).not.toBeNull()
    expect(n!.cards[0].lapses).toBe(1)
    expect(n!.cards[0].note).toBe("")
    expect(n!.total).toBe(1)
    expect(n!.topics).toEqual(["Optics"])
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeDeckBrowse({ cards: [{ key: "k", topic: "T", due: "d", interval_days: 0, reps: 0, lapses: 0 }], total: 1, showing: 1, topics: [] })).toBeNull()
    expect(normalizeDeckBrowse({ cards: [{ key: "k", topic: "T", question: "q", due: "d", interval_days: -1, reps: 0, lapses: 0 }], total: 1, showing: 1, topics: [] })).toBeNull()
    expect(normalizeDeckBrowse({ cards: [], total: -1, showing: 0, topics: [] })).toBeNull()
    expect(normalizeDeckBrowse({ cards: [], total: 0, showing: 0 })).toBeNull()
    expect(normalizeDeckBrowse(null)).toBeNull()
  })
})

// Card 64: note previews are capped at 80 chars with an ellipsis suffix;
// the CSS .dbrow-src one-line ellipsis stays for width.
describe("previewNote", () => {
  it("caps an 81-char note at 80 chars plus an ellipsis", () => {
    const n = "x".repeat(81)
    const out = previewNote(n)
    expect(out.length).toBe(81)
    expect(out.startsWith("x".repeat(80))).toBe(true)
    expect(out.endsWith("\u2026")).toBe(true)
  })

  it("keeps a note at or under 80 chars verbatim", () => {
    expect(previewNote("from your notes: thin lens")).toBe("from your notes: thin lens")
    expect(previewNote("y".repeat(80)).length).toBe(80)
  })
})
