import { describe, it, expect } from "vitest"
import { mockResultText, type MTMissedRow } from "./SarvamMockTest"

const rows: MTMissedRow[] = [
  { id: "q1", subject: "chemistry", question: "why is the sky blue during the day", marks: 2 },
]

describe("share text names the top missed question (1915 fire card)", () => {
  it("adds the top-miss line when missed rows are given", () => {
    const t = mockResultText(8, 10, "chemistry", "drill", null, null, null, null, null, rows, null)
    expect(t).toContain("Top miss: why is the sky blue during the day (chemistry)")
  })
  it("omits the line without rows", () => {
    const t = mockResultText(8, 10, "chemistry", "drill")
    expect(t).not.toContain("Top miss: ")
  })
})
