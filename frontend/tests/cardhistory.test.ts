import { describe, expect, it } from "vitest"
import { normalizeCardHistory, normalizeDeckPick } from "../src/SarvamCardHistory"

describe("normalizeCardHistory", () => {
  it("keeps a well-formed history", () => {
    const n = normalizeCardHistory({
      key: "Optics::lens?", topic: "Optics", question: "lens?", due: "2026-12-27T10:00:00+00:00",
      interval_days: 1, reps: 1, lapses: 1,
      entries: [{ at: "2026-12-27T09:00:00+00:00", rating: "good" }, { at: "2026-12-27T09:05:00+00:00", rating: "again" }],
      total: 2,
    })
    expect(n).not.toBeNull()
    expect(n!.entries.map(e => e.rating)).toEqual(["good", "again"])
    expect(n!.lapses).toBe(1)
    expect(n!.total).toBe(2)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeCardHistory({ key: "k", topic: "T", question: "q", due: "d", interval_days: 0, reps: 0, lapses: 0, entries: [{ at: "x" }], total: 0 })).toBeNull()
    expect(normalizeCardHistory({ key: "k", topic: "T", question: "q", due: "d", interval_days: 0, reps: 0, lapses: 0, total: 0 })).toBeNull()
    expect(normalizeCardHistory({ key: "k", topic: "T", question: "q", due: "d", interval_days: -1, reps: 0, lapses: 0, entries: [], total: 0 })).toBeNull()
    expect(normalizeCardHistory({ key: "k", topic: "T", question: "q", due: "d", interval_days: 0, reps: 0, lapses: 0, entries: [], total: -1 })).toBeNull()
    expect(normalizeCardHistory(null)).toBeNull()
  })
})

describe("normalizeDeckPick", () => {
  it("maps rows to picker options and tolerates junk", () => {
    expect(normalizeDeckPick({ cards: [{ key: "k", question: "q?" }, { junk: true }, null] })).toEqual([{ key: "k", label: "q?" }])
    expect(normalizeDeckPick({ cards: "no" })).toEqual([])
    expect(normalizeDeckPick(null)).toEqual([])
  })
})
