import { describe, it, expect } from "vitest"
import { chronicCountText } from "./SarvamMockTest"

describe("chronicCountText", () => {
  it("names the repeat count beside the chronic weakest", () => {
    expect(chronicCountText(3, 31)).toBe(" (3 of 31 mocks)")
  })
  it("stays empty without a count or history", () => {
    expect(chronicCountText(null, 31)).toBe("")
    expect(chronicCountText(3, 0)).toBe("")
  })
})
