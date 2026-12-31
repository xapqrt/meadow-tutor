import { describe, it, expect } from "vitest"
import { bestMockLine } from "./SarvamMockTest"

const t = (name: string | null, score: number | null, max: number | null, date: string | null) => ({ name, score, max, date })

describe("bestMockLine", () => {
  it("names the best-scoring mock with its score and when it was taken", () => {
    expect(bestMockLine([t("Full syllabus", 30, 45, "2026-12-30"), t("Mock 2", 38, 45, "2026-12-31")])).toBe("Best mock: Mock 2 38/45 (84%), taken Dec 31")
  })
  it("breaks pct ties by the later date and stays bare without scorable rows", () => {
    expect(bestMockLine([t("A", 36, 45, "2026-12-29"), t("B", 36, 45, "2026-12-31")])).toBe("Best mock: B 36/45 (80%), taken Dec 31")
    expect(bestMockLine([t("X", null, 45, "2026-12-30")])).toBe(null)
    expect(bestMockLine([])).toBe(null)
  })
})
