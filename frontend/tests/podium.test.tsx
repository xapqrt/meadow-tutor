import { describe, expect, it } from "vitest"
import { mockPodiumRows, podiumRowAria } from "../src/SarvamMockTest"

const pm = {
  score: 7, max: 10, minutes: 45, weakest_subject: "Chemistry", drill_next: "",
  per_subject: {
    Physics: { score: 4, max: 4 },
    Chemistry: { score: 1, max: 3 },
    Maths: { score: 2, max: 3 },
    Bio: { score: 0, max: 0 },
  },
} as any

describe("mockPodiumRows", () => {
  it("ranks top 3 by accuracy, strongest first", () => {
    const rows = mockPodiumRows(pm)
    expect(rows.map((r) => r.subject)).toEqual(["Physics", "Maths", "Chemistry"])
    expect(rows[0]).toMatchObject({ rank: 1, subject: "Physics", score: 4, max: 4, pct: 100 })
    expect(rows[2].pct).toBe(33)
  })
  it("skips zero-max subjects and caps at 3 rows", () => {
    const rows = mockPodiumRows(pm)
    expect(rows.every((r) => r.max > 0)).toBe(true)
    expect(rows.length).toBe(3)
  })
  it("null postmortem gives no rows; aria names rank, subject, score", () => {
    expect(mockPodiumRows(null)).toEqual([])
    const first = mockPodiumRows(pm)[0]
    expect(podiumRowAria(first)).toContain("Best subject")
    expect(podiumRowAria(first)).toContain("Physics")
  })
})
