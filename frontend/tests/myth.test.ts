import { describe, expect, it } from "vitest"
import { normalizeMyth } from "../src/SarvamMythCheck"

// The myth adapter: mock and live Sarvam replies flow through this same path,
// so junk shapes must degrade to null, never a crash.
const myth = {
  topic: "Electricity",
  claim: "resistance of a metal rises with temperature",
  verdict: "true",
  why: "Mock why: lattice vibrations scatter electrons more.",
  fix: "Mock fix: except for carbon, which falls.",
  retest: { question: "Mock retest item", options: ["A", "B", "C", "D"], answer_index: 2 },
}

describe("normalizeMyth", () => {
  it("maps a good verdict shape", () => {
    expect(normalizeMyth(myth)).toEqual(myth)
  })

  it("rejects junk and unknown verdicts", () => {
    expect(normalizeMyth(null)).toBe(null)
    expect(normalizeMyth({})).toBe(null)
    expect(normalizeMyth({ topic: "T", claim: "C", verdict: "maybe", why: "w" })).toBe(null)
    expect(normalizeMyth({ topic: "T", claim: "C", verdict: "true", why: "" })).toBe(null)
  })

  it("keeps a missing retest optional", () => {
    const n = normalizeMyth({ topic: "T", claim: "C", verdict: "partial", why: "w", fix: "f" })
    expect(n).toEqual({ topic: "T", claim: "C", verdict: "partial", why: "w", fix: "f", retest: null })
  })
})
