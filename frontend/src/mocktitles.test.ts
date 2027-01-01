import { describe, expect, it } from "vitest"
import { costliestMissTitle, chronicChipAria } from "./SarvamMockTest"

describe("costliestMissTitle explains the basis (0830 fire)", () => {
  it("names the mock and the lowest-marked basis", () => {
    expect(costliestMissTitle([{ id: "q1", subject: "physics", marks: 0, question: "state X" }], "JEE Mock Test")).toBe("Lowest-marked missed question in JEE Mock Test (the marks it costs you)")
  })
  it("falls back to that mock when unnamed", () => {
    expect(costliestMissTitle([{ id: "q2", subject: "maths", marks: 1, question: "y" }], null)).toBe("Lowest-marked missed question in that mock (the marks it costs you)")
  })
  it("null when nothing was missed", () => {
    expect(costliestMissTitle([], "JEE Mock Test")).toBeNull()
    expect(costliestMissTitle(null, "JEE Mock Test")).toBeNull()
  })
})

describe("chronic badge title reuses the count-basis aria (0830 fire)", () => {
  it("states the across-all-mocks basis", () => {
    expect(chronicChipAria(4, 3, "chemistry")).toContain("across 4 logged mocks")
  })
})
