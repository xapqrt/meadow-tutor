import { describe, expect, it } from "vitest"
import { deckProgress } from "../src/SarvamDeckStats"

describe("deck progress meter (card 80)", () => {
  it("counts graded as total minus fresh", () => {
    expect(deckProgress(8, 4)).toEqual({ graded: 4, pct: 50 })
    expect(deckProgress(10, 0)).toEqual({ graded: 10, pct: 100 })
    expect(deckProgress(10, 10)).toEqual({ graded: 0, pct: 0 })
    expect(deckProgress(11, 2)).toEqual({ graded: 9, pct: 82 })
  })
  it("guards impossible inputs", () => {
    expect(deckProgress(0, 0)).toBe(null)
    expect(deckProgress(8, 12)).toEqual({ graded: 0, pct: 0 })
    expect(deckProgress(10, -1)).toBe(null)
  })
})
