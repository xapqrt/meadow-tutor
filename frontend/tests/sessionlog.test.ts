import { describe, expect, it } from "vitest"
import { normalizeSessionLog } from "../src/SarvamSessionLog"

// The session-log adapter composes the today-vs-target block on the desk.
describe("normalizeSessionLog", () => {
  it("keeps a well-formed log with sessions and a 7-day strip", () => {
    const n = normalizeSessionLog({
      date: "2026-12-27", target: 50, reviews_today: 2, remaining: 48, pct: 4,
      sessions: [{ start: "2026-12-27T10:30:00", end: "2026-12-27T10:40:00", gradings: 2, recalled: 1, minutes: 10 }],
      days: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-2${i + 1}`, reviews: i })),
    })
    expect(n).not.toBeNull()
    expect(n && n.sessions[0].gradings).toBe(2)
    expect(n && n.remaining).toBe(48)
    expect(n && n.days.length).toBe(7)
  })

  it("rejects malformed payloads and inconsistent counts", () => {
    expect(normalizeSessionLog({ date: "junk" })).toBeNull()
    expect(normalizeSessionLog({ date: "2026-12-27", target: 50, reviews_today: 2, remaining: 47, pct: 4, sessions: [], days: [] })).toBeNull()
    expect(normalizeSessionLog({
      date: "2026-12-27", target: 50, reviews_today: 2, remaining: 48, pct: 4,
      sessions: [{ start: "2026-12-27T10:30:00", end: "2026-12-27T10:40:00", gradings: 2, recalled: 3, minutes: 10 }],
      days: [],
    })).toBeNull()
    expect(normalizeSessionLog(null)).toBeNull()
    expect(normalizeSessionLog("junk")).toBeNull()
  })
})
