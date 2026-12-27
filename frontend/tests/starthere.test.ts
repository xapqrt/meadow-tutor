import { describe, expect, it } from "vitest"
import { normalizeSessionStart } from "../src/SarvamStartHere"

// The start-card adapter: the /starthere reply flows through
// normalizeSessionStart before the desk prints the one action line.
describe("normalizeSessionStart", () => {
  it("keeps a well-formed reply and keeps stats intact", () => {
    const n = normalizeSessionStart({
      due_now: 3, streak_current: 1, streak_best: 4, today_active: true,
      last_active: "2026-12-27", retention_recent: 67, reviews_recent: 9,
      weakest: "Optics", weakest_accuracy: 0, first_action: "Clear 3 due cards",
      note: "streak alive today",
    })
    expect(n).not.toBeNull()
    expect(n!.first_action).toBe("Clear 3 due cards")
    expect(n!.retention_recent).toBe(67)
    expect(n!.weakest).toBe("Optics")
  })

  it("drops malformed replies instead of crashing the desk", () => {
    const ok = { due_now: 0, streak_current: 0, streak_best: 0, today_active: false, last_active: null, retention_recent: null, reviews_recent: 0, weakest: null, weakest_accuracy: null, first_action: "Add a card to grow the deck", note: "x" }
    expect(normalizeSessionStart({ ...ok, due_now: -1 })).toBeNull()
    expect(normalizeSessionStart({ ...ok, retention_recent: 150 })).toBeNull()
    expect(normalizeSessionStart({ ...ok, today_active: "yes" })).toBeNull()
    expect(normalizeSessionStart({ ...ok, first_action: "  " })).toBeNull()
    expect(normalizeSessionStart(null)).toBeNull()
  })
})
