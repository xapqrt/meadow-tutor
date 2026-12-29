import { describe, expect, it } from "vitest"
import { mockResultText } from "../src/SarvamMockTest"

describe("one-tap copy-result (card 82)", () => {
  it("summarizes score, weakest and next step", () => {
    expect(mockResultText(8, 24, "chemistry", "drill chemistry")).toBe("Mock result: 8/24 (33%). Weakest: chemistry. Next: drill chemistry")
    expect(mockResultText(7, 8, "physics", "drill physics")).toBe("Mock result: 7/8 (88%). Weakest: physics. Next: drill physics")
  })
  it("handles missing subject and drill, and a zero max", () => {
    expect(mockResultText(4, 8, "", "")).toBe("Mock result: 4/8 (50%)")
    expect(mockResultText(0, 0, "maths", "drill maths")).toBe("Mock result: 0/0 (0%). Weakest: maths. Next: drill maths")
  })
})
