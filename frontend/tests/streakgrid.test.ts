import { describe, expect, it } from "vitest"
import { normalizeStreakGrid } from "../src/SarvamStreak"

describe("normalizeStreakGrid", () => {
  it("keeps a well-formed 28-day grid", () => {
    const cells = Array.from({ length: 28 }, (_, i) => ({ date: "2026-12-" + String(i + 1).padStart(2, "0"), active: i === 27 }))
    const n = normalizeStreakGrid({ days: 28, active_cells: 1, cells })
    expect(n).not.toBeNull()
    expect(n?.days).toBe(28)
    expect(n?.activeCells).toBe(1)
    expect(n?.cells[27].active).toBe(true)
  })

  it("rejects a cell-count mismatch", () => {
    const cells = Array.from({ length: 27 }, () => ({ date: "2026-12-01", active: false }))
    expect(normalizeStreakGrid({ days: 28, active_cells: 0, cells })).toBeNull()
  })

  it("rejects a malformed cell", () => {
    const cells = Array.from({ length: 28 }, () => ({ date: "2026-12-01" }))
    expect(normalizeStreakGrid({ days: 28, active_cells: 0, cells })).toBeNull()
  })
})
