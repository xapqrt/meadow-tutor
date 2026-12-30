import { describe, it, expect } from "vitest"
import { mockKeyboardCompleteHint, keyHintAria } from "./SarvamMockTest"

describe("mockKeyboardCompleteHint (queue row: keyboard-complete hint wording)", () => {
  it("keeps the old line on an all-option paper", () => {
    expect(mockKeyboardCompleteHint(6, 6)).toBe("All 6 questions answered by keyboard. Press S to submit.")
  })
  it("names the option count when short-answer questions sit in the paper", () => {
    expect(mockKeyboardCompleteHint(3, 6)).toBe("3 option questions answered by keyboard. Short-answer blanks go in on the second S.")
  })
  it("handles a single option question and an option-free paper", () => {
    expect(mockKeyboardCompleteHint(1, 4)).toBe("1 option question answered by keyboard. Short-answer blanks go in on the second S.")
    expect(mockKeyboardCompleteHint(0, 3)).toBe("No option questions to answer by keyboard. Blanks go in on the second S.")
  })
  it("returns null for an empty paper", () => {
    expect(mockKeyboardCompleteHint(0, 0)).toBeNull()
  })
})

describe("keyHintAria shortCount variant", () => {
  it("says option questions answered when short-answers remain", () => {
    expect(keyHintAria(null, 6, 3)).toBe("Keyboard answering: all option questions answered, 3 short-answer questions submit blank")
  })
  it("keeps the default line without short-answers and the target line unchanged", () => {
    expect(keyHintAria(null, 6)).toBe("Keyboard answering: all questions answered")
    expect(keyHintAria({ id: "q1", index: 2 }, 6, 3)).toBe("Keyboard answering: question 3 of 6, press 1 to 4 to pick an option")
  })
})
