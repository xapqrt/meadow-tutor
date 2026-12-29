import { describe, expect, it } from "vitest"
import { mockKeySubmit } from "./SarvamMockTest"

describe("mockKeySubmit (card 107: press S to submit the mock)", () => {
  it("fires on s once every keyboard-answerable question is answered", () => {
    expect(mockKeySubmit("s", true, false)).toBe("submit")
  })
  it("accepts the uppercase key too", () => {
    expect(mockKeySubmit("S", true, false)).toBe("submit")
  })
  it("stays silent while an answerable question is still open", () => {
    expect(mockKeySubmit("s", false, false)).toBe(null)
  })
  it("never submits while typing in an input", () => {
    expect(mockKeySubmit("s", true, true)).toBe(null)
    expect(mockKeySubmit("S", true, true)).toBe(null)
  })
  it("ignores every other key", () => {
    expect(mockKeySubmit("a", true, false)).toBe(null)
    expect(mockKeySubmit("Enter", true, false)).toBe(null)
  })
})
