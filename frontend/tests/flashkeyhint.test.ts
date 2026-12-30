import { describe, expect, it } from "vitest"
import { flashcardsKeyHint } from "../src/SarvamFlashcards"

describe("flashcardsKeyHint", () => {
  it("single card names only the flip key", () => {
    expect(flashcardsKeyHint(1)).toBe("Enter or Space flips the card.")
  })
  it("multi-card deck adds the arrow keys", () => {
    expect(flashcardsKeyHint(10)).toBe("Enter or Space flips the card. Arrow keys move the open card.")
  })
  it("zero cards still reads as the flip key", () => {
    expect(flashcardsKeyHint(0)).toBe("Enter or Space flips the card.")
  })
})
