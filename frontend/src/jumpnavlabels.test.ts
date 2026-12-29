import { describe, it, expect } from "vitest"
import { JUMP_LABELS, jumpId } from "./jumpnav"

// The chip strip maps one label to one card BY INDEX: when a card joins
// sarvamCards without a label here, every chip after it points one card off
// (caught in the 1500 fire, Dec 29). This test is the drift alarm.
describe("JUMP_LABELS alignment", () => {
  it("keeps the cheat-sheet, panic and exam-day chips on their cards", () => {
    expect(JUMP_LABELS[44]).toBe("Cheat sheet")
    expect(JUMP_LABELS[45]).toBe("Panic mode")
    expect(JUMP_LABELS[46]).toBe("Exam day")
  })
  it("covers every desk card", () => {
    expect(JUMP_LABELS.length).toBe(61)
  })
  it("has no duplicate labels", () => {
    expect(new Set(JUMP_LABELS).size).toBe(JUMP_LABELS.length)
  })
  it("jumpId keeps the card-N anchor scheme", () => {
    expect(jumpId(44)).toBe("card-44")
  })
})
