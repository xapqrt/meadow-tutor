import { describe, expect, it } from "vitest"
import { normalizeChapters, syllabusCoverageRows, weightedCoveragePct, coverageRowAria } from "../src/SarvamDeckStats"

const chapters = [
  { id: 1, subject: "Physics", chapter: "Optics" },
  { id: 2, subject: "Physics", chapter: "Waves" },
  { id: 3, subject: "Chemistry", chapter: "Moles" },
]

describe("syllabusCoverageRows", () => {
  it("counts covered chapters from deck topics, per subject", () => {
    const rows = syllabusCoverageRows(normalizeChapters(chapters), ["Optics"])
    expect(rows.find((r) => r.subject === "Physics")).toMatchObject({ total: 2, covered: 1, pct: 50 })
    expect(rows.find((r) => r.subject === "Chemistry")).toMatchObject({ total: 1, covered: 0, pct: 0 })
  })
  it("matches topics case-insensitively and weights JEE subjects equally", () => {
    const rows = syllabusCoverageRows(normalizeChapters(chapters), ["optics"])
    expect(weightedCoveragePct(rows)).toBe(25)
  })
  it("handles empty data; aria names the count", () => {
    expect(syllabusCoverageRows([], [])).toEqual([])
    expect(weightedCoveragePct([])).toBe(null)
    const rows = syllabusCoverageRows(normalizeChapters(chapters), ["Optics"])
    expect(coverageRowAria(rows[0])).toContain("1 of 2")
  })
})
