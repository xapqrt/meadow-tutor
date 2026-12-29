import { describe, expect, it } from "vitest"
import { weakChip } from "./SarvamMockTest"

describe("weakChip", () => {
  it("names the weakest subject when the row has one", () => {
    expect(weakChip("Physics")).toBe("weakest: Physics")
  })
  it("renders nothing when the row has no weakest subject", () => {
    expect(weakChip(null)).toBeNull()
    expect(weakChip("   ")).toBeNull()
  })
})
