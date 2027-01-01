import { describe, it, expect } from "vitest"
import { chronicChipAria } from "./SarvamMockTest"

describe("chronicChipAria", () => {
  it("carries the repeat count", () => {
    expect(chronicChipAria(31, 26, "chemistry")).toBe("Chronic weakest subject across 31 logged mocks, weakest in 26 of them: chemistry")
  })
  it("stays plain without a count", () => {
    expect(chronicChipAria(31, null, "chemistry")).toBe("Chronic weakest subject across 31 logged mocks: chemistry")
  })
})
