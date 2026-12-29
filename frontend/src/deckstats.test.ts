import { describe, expect, it } from "vitest"
import { fmtCheckedAt } from "./SarvamDeckStats"

describe("fmtCheckedAt", () => {
  it("formats checked HH:MM with zero padding", () => {
    const ts = new Date(2026, 11, 29, 14, 5).getTime()
    expect(fmtCheckedAt(ts)).toBe("checked 14:05")
  })
  it("returns null when nothing is checked yet", () => {
    expect(fmtCheckedAt(null)).toBeNull()
  })
})
