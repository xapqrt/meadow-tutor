import { describe, it, expect } from "vitest"
import { mockResultText, type MTMissedRow } from "./SarvamMockTest"

describe("mockResultText missed_subjects fallback", () => {
  it("falls back to a subject-misses line when the history join is empty", () => {
    const got = mockResultText(7, 10, "physics", "retry wave optics", null, null, null, null, null, [], { chemistry: 2, physics: 1 })
    expect(got).toContain("misses: chemistry (2), physics (1)")
  })

  it("keeps the costliest-miss line when the join matched (join wins)", () => {
    const rows: MTMissedRow[] = [{ id: "q1", subject: "chemistry", question: "why is the sky blue during the day", marks: 2 }]
    const got = mockResultText(7, 10, "physics", "retry", null, null, null, null, null, rows, { chemistry: 2 })
    expect(got).toContain("costliest miss:")
    expect(got).not.toContain("misses:")
  })

  it("adds nothing when both the join and missed_subjects are empty", () => {
    const got = mockResultText(7, 10, "physics", "retry", null, null, null, null, null, [], {})
    expect(got).not.toContain("misses:")
    expect(got).not.toContain("costliest miss:")
  })
})
