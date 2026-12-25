import { describe, expect, it } from "vitest"
import { normalizeEli5 } from "../src/SarvamEli5"

describe("eli5 adapter", () => {
  it("keeps a real answer with its topic", () => {
    expect(normalizeEli5({ topic: "Thin lens formula", text: "Socho ek magnifying glass..." })).toEqual({
      topic: "Thin lens formula",
      text: "Socho ek magnifying glass...",
    })
  })
  it("rejects junk and blank text", () => {
    expect(normalizeEli5(null)).toBeNull()
    expect(normalizeEli5({})).toBeNull()
    expect(normalizeEli5({ topic: "x", text: "   " })).toBeNull()
    expect(normalizeEli5({ text: "answer" })).toEqual({ topic: "", text: "answer" })
  })
})
