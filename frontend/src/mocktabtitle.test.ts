import { describe, it, expect } from "vitest"
import { mockTabTitle, MOCK_TAB_BASE } from "./SarvamMockTest"

describe("mockTabTitle", () => {
  it("formats the full clock", () => {
    expect(mockTabTitle(45 * 60)).toBe("45:00 left - Meadow Tutor")
  })
  it("pads seconds", () => {
    expect(mockTabTitle(9 * 60 + 5)).toBe("9:05 left - Meadow Tutor")
  })
  it("clamps overtime to zero", () => {
    expect(mockTabTitle(-4)).toBe("0:00 left - Meadow Tutor")
  })
  it("restores the base title", () => {
    expect(MOCK_TAB_BASE).toBe("Meadow Tutor")
  })
})
