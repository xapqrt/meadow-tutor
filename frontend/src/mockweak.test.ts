import { describe, expect, it } from "vitest"
import { weakChip, weakChipTitle } from "./SarvamMockTest"

describe("weakChip", () => {
  it("names the weakest subject when the row has one", () => {
    expect(weakChip("Physics")).toBe("weakest: Physics")
  })
  it("renders nothing when the row has no weakest subject", () => {
    expect(weakChip(null)).toBeNull()
    expect(weakChip("   ")).toBeNull()
  })
})

describe("weakChipTitle names the per-test weakest subject (0715 fire)", () => {
  it("names the test by name with its weakest subject", () => {
    expect(weakChipTitle({ name: "JEE Midterm", date: null, weakest_subject: "Physics" })).toBe("Weakest subject in JEE Midterm: Physics")
    expect(weakChipTitle({ name: null, date: "2026-12-30", weakest_subject: "Chemistry" })).toBe("Weakest subject in 2026-12-30: Chemistry")
  })
  it("falls back to that mock and stays null on blank or missing weakest", () => {
    expect(weakChipTitle({ name: null, date: null, weakest_subject: "Maths" })).toBe("Weakest subject in that mock: Maths")
    expect(weakChipTitle({ name: "M1", weakest_subject: "  " })).toBeNull()
    expect(weakChipTitle(null)).toBeNull()
  })
})
