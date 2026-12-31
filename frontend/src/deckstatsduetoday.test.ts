import { describe, expect, it } from "vitest"
import { dueTodaySuffix } from "./SarvamDeckStats"

describe("dueTodaySuffix", () => {
  it("appends the count of cards landing later today", () => {
    expect(dueTodaySuffix(3, 5)).toBe(" \u00b7 2 more land today")
  })
  it("stays silent when nothing more lands today", () => {
    expect(dueTodaySuffix(5, 5)).toBeNull()
    expect(dueTodaySuffix(5, undefined)).toBeNull()
  })
})
