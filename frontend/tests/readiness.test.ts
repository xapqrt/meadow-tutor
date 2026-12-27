import { describe, expect, it } from "vitest"
import { normalizeDeckReadiness } from "../src/SarvamReadiness"

// The readiness adapter: the /readiness reply flows through
// normalizeDeckReadiness before the desk prints the mix bar.
describe("normalizeDeckReadiness", () => {
  it("keeps a well-formed reply with buckets that sum to total", () => {
    const n = normalizeDeckReadiness({
      total: 10, fledgling: 4, settling: 3, solid: 2, locked_in: 1,
      readiness_pct: 40, level: "Taking shape", avg_interval: 5.2,
    })
    expect(n).not.toBeNull()
    expect(n!.level).toBe("Taking shape")
    expect(n!.avg_interval).toBe(5.2)
    expect(n!.locked_in).toBe(1)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    const ok = { total: 10, fledgling: 4, settling: 3, solid: 2, locked_in: 1, readiness_pct: 40, level: "Taking shape", avg_interval: 5.2 }
    expect(normalizeDeckReadiness({ ...ok, solid: 3 })).toBeNull()
    expect(normalizeDeckReadiness({ ...ok, level: "Strong" })).toBeNull()
    expect(normalizeDeckReadiness({ ...ok, readiness_pct: 140 })).toBeNull()
    expect(normalizeDeckReadiness({ ...ok, avg_interval: -1 })).toBeNull()
    expect(normalizeDeckReadiness(null)).toBeNull()
  })
})
