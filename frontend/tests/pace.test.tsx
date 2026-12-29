import { describe, expect, it } from "vitest"
import { paceInfo } from "../src/SarvamMockTest"

describe("paceInfo", () => {
  it("returns null on bad input (unstarted, backwards clock, no minutes, no questions)", () => {
    expect(paceInfo(0, 1000, 10, 10)).toBe(null)
    expect(paceInfo(1000, 500, 10, 10)).toBe(null)
    expect(paceInfo(1000, 2000, 0, 10)).toBe(null)
    expect(paceInfo(1000, 2000, 10, 0)).toBe(null)
  })
  it("flags behind when elapsed passes the paper target", () => {
    const on = paceInfo(1000, 31000, 10, 20)
    expect(on).toMatchObject({ elapsedSec: 30, targetSec: 600, secPerQuestion: 30, behind: false })
    const over = paceInfo(1000, 602000, 10, 20)
    expect(over).toMatchObject({ behind: true, elapsedSec: 601 })
    expect(over && over.aria).toContain("behind")
  })
  it("formats the label with m:ss and pace", () => {
    const pi = paceInfo(1000, 62000, 10, 20)
    expect(pi && pi.label).toContain("1:01 / 10:00")
    expect(pi && pi.label).toContain("30s/q")
  })
})
