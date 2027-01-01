import { describe, it, expect } from "vitest"
import { mockSwingText } from "./SarvamMockTest"

describe("mockSwingText", () => {
  it("names the biggest jump across logged mocks", () => {
    expect(mockSwingText([
      { score: 10, name: "Mock 1" },
      { score: 12, name: "Mock 2" },
      { score: 18, name: "Mock 3" },
    ])).toBe("Biggest jump: +6 pts, Mock 3 vs Mock 2")
  })
  it("names the biggest drop when that dominates", () => {
    expect(mockSwingText([
      { score: 18, name: "Mock 1" },
      { score: 15, name: "Mock 2" },
      { score: 16, name: "Mock 3" },
    ])).toBe("Biggest drop: -3 pts, Mock 2 vs Mock 1")
  })
})
