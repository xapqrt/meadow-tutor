import { describe, it, expect } from "vitest"
import { mockPaceLine } from "./SarvamMockTest"

const t = (date: string | null, minutes: number | null, elapsed_seconds: number | null) => ({ date, minutes, elapsed_seconds })

describe("mockPaceLine", () => {
  it("names the fastest and slowest completed mocks with minutes and dates", () => {
    expect(mockPaceLine([t("2026-12-29", 45, 1800), t("2026-12-31", 45, 3480)])).toBe("Pace: fastest mock 30 min (Dec 29), slowest 58 min (Dec 31)")
  })
  it("stays bare for a single row or rows without elapsed seconds", () => {
    expect(mockPaceLine([t("2026-12-30", 45, 1800)])).toBe(null)
    expect(mockPaceLine([t("2026-12-30", 45, null)])).toBe(null)
    expect(mockPaceLine([])).toBe(null)
  })
})
