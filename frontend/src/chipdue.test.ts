import { describe, it, expect } from "vitest"
import { chipDueFlag } from "./todaydues"

describe("chipDueFlag", () => {
  it("flags the Flashcards chip when deck dues exist", () => {
    expect(chipDueFlag("Flashcards", 6)).toBe(6)
  })
  it("stays quiet for other chips and for zero dues", () => {
    expect(chipDueFlag("Flashcards", 0)).toBeNull()
    expect(chipDueFlag("Deck stats", 6)).toBeNull()
    expect(chipDueFlag(undefined, 6)).toBeNull()
  })
})
