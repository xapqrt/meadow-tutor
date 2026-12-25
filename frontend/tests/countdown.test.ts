import { describe, expect, it } from "vitest"
import { normalizeCountdown } from "../src/SarvamCountdown"

describe("countdown adapter", () => {
  it("keeps the real shape and rounds the days", () => {
    expect(normalizeCountdown({ exam: "JEE", days_left: 149.7 })).toEqual({ exam: "JEE", days_left: 150 })
  })
  it("rejects junk", () => {
    expect(normalizeCountdown(null)).toBeNull()
    expect(normalizeCountdown({ exam: "", days_left: 3 })).toBeNull()
    expect(normalizeCountdown({ exam: "JEE", days_left: "many" })).toBeNull()
  })
})
