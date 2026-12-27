import { describe, expect, it } from "vitest"
import { normalizeMistakeTypes } from "../src/SarvamMistakeTypes"

// The mistake-types adapter feeds the error-lens split on the desk.
describe("normalizeMistakeTypes", () => {
  it("keeps a well-formed split and its rows", () => {
    const n = normalizeMistakeTypes({
      total: 3, buckets: { blank: 1, sign: 0, slip: 1, concept: 1 }, biggest: "concept",
      rows: [{ ts: "2026-12-27T10:00:00", topic: "Optics", question: "snell?", kind: "concept" }],
    })
    expect(n).not.toBeNull()
    expect(n && n.buckets.concept).toBe(1)
    expect(n && n.biggest).toBe("concept")
    expect(n && n.rows[0].topic).toBe("Optics")
  })

  it("rejects sums that do not match and unknown kinds", () => {
    expect(normalizeMistakeTypes({ total: 3, buckets: { blank: 1, sign: 0, slip: 1, concept: 0 }, biggest: null, rows: [] })).toBeNull()
    expect(normalizeMistakeTypes({ total: 1, buckets: { blank: 0, sign: 0, slip: 0, concept: 1 }, biggest: "junk", rows: [] })).toBeNull()
    expect(normalizeMistakeTypes({ total: 1, buckets: { blank: 0, sign: 0, slip: 0, concept: 1 }, biggest: null, rows: [{ topic: "t", question: "q", kind: "junk" }] })).toBeNull()
    expect(normalizeMistakeTypes(null)).toBeNull()
  })
})
