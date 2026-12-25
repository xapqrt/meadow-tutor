import { describe, expect, it } from "vitest"
import { normalizeBrainDump } from "../src/SarvamBrainDump"

// The brain-dump adapter: the mock and the live Sarvam reply flow through this same
// path, so junk shapes must degrade to null, never a crash.
describe("normalizeBrainDump", () => {
  it("maps score and point lists", () => {
    const n = normalizeBrainDump({
      topic: "Photosynthesis",
      score: 66.6,
      covered: ["chlorophyll absorbs light"],
      missing: ["Calvin cycle", "light reactions"],
    })
    expect(n).toEqual({
      topic: "Photosynthesis",
      score: 67,
      covered: ["chlorophyll absorbs light"],
      missing: ["Calvin cycle", "light reactions"],
    })
  })

  it("rejects junk shapes and clamps wild scores", () => {
    expect(normalizeBrainDump(null)).toBe(null)
    expect(normalizeBrainDump({})).toBe(null)
    expect(normalizeBrainDump({ topic: "T", score: "high", covered: [], missing: [] })).toBe(null)
    const n = normalizeBrainDump({ topic: "T", score: 420, covered: ["a"], missing: [] })
    expect(n).toEqual({ topic: "T", score: 100, covered: ["a"], missing: [] })
  })
})
