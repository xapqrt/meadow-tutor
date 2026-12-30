import { describe, expect, it } from "vitest"
import { mocksLoggedToday, type MTHistory } from "../src/SarvamMockTest"

const hist = (dates: (string | null)[]): MTHistory =>
  ({
    tests: dates.map((date) => ({ name: "Mock", score: 10, max: 20, weakest_subject: null, delta_vs_prev: null, date, minutes: null, elapsed_seconds: null, missed: [] })),
    count: dates.length,
    chronic_weakest: null,
    trend: "",
    subject_accuracy: [],
  }) as unknown as MTHistory

describe("mocksLoggedToday (card: postmortem header logged-today count)", () => {
  it("counts only rows dated today", () => {
    const today = new Date().toLocaleDateString("en-CA")
    expect(mocksLoggedToday(hist([today + "T10:00:00", today + "T09:00:00"]))).toBe(2)
  })
  it("ignores other days and null dates", () => {
    const today = new Date().toLocaleDateString("en-CA")
    expect(mocksLoggedToday(hist([today + "T10:00:00", "2026-12-29T10:00:00", null]))).toBe(1)
  })
  it("is 0 for null history", () => {
    expect(mocksLoggedToday(null)).toBe(0)
  })
})
