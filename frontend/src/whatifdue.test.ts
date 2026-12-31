import { describe, it, expect } from "vitest"
import { whatIfDueText } from "./SarvamWhatIf"

const t = new Date(2026, 11, 31, 12, 0, 0)

describe("whatIfDueText", () => {
  it("names the verdict in days with the calendar date", () => {
    expect(whatIfDueText(3, t)).toBe("due in 3 days, Jan 3")
  })
  it("stays plain for immediate and next-day dues", () => {
    expect(whatIfDueText(0, t)).toBe("due today")
    expect(whatIfDueText(1, t)).toBe("due tomorrow")
  })
})
