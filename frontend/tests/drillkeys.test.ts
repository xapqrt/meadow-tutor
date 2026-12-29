import { describe, expect, it } from "vitest"
import { drillKeyAction } from "../src/SarvamDrill"

// Card 88: keyboard drill keys - G grades Got it, M grades Missed, only once
// the answer is revealed, and never while the reader is typing in a field.
describe("drillKeyAction", () => {
  it("grades G as got only when the answer is open", () => {
    expect(drillKeyAction("g", true, "BODY", false)).toBe("got")
    expect(drillKeyAction("G", true, "BODY", false)).toBe("got")
    expect(drillKeyAction("g", false, "BODY", false)).toBeNull()
  })

  it("grades M as missed only when the answer is open", () => {
    expect(drillKeyAction("m", true, "BODY", false)).toBe("missed")
    expect(drillKeyAction("M", true, "BODY", false)).toBe("missed")
    expect(drillKeyAction("m", false, "BODY", false)).toBeNull()
  })

  it("never grades while the reader is typing", () => {
    expect(drillKeyAction("g", true, "INPUT", false)).toBeNull()
    expect(drillKeyAction("m", true, "TEXTAREA", false)).toBeNull()
    expect(drillKeyAction("g", true, "SELECT", false)).toBeNull()
    expect(drillKeyAction("g", true, "P", true)).toBeNull()
  })

  it("ignores every other key", () => {
    expect(drillKeyAction("x", true, "BODY", false)).toBeNull()
    expect(drillKeyAction("Enter", true, "BODY", false)).toBeNull()
    expect(drillKeyAction("g", true, null, false)).toBe("got")
  })
})
