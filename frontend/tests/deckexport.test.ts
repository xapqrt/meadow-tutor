import { describe, expect, it } from "vitest"
import { normalizeDeckExport } from "../src/SarvamDeckExport"

describe("normalizeDeckExport", () => {
  it("keeps a well-formed export info payload", () => {
    const n = normalizeDeckExport({ version: 1, total: 3, reviews: 5, topics: 2, bytes: 4210 })
    expect(n).not.toBeNull()
    expect(n!.total).toBe(3)
    expect(n!.topics).toBe(2)
    expect(n!.bytes).toBe(4210)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeDeckExport({ version: 2, total: 1, reviews: 0, topics: 1, bytes: 10 })).toBeNull()
    expect(normalizeDeckExport({ version: 1, total: -1, reviews: 0, topics: 1, bytes: 10 })).toBeNull()
    expect(normalizeDeckExport({ version: 1, total: 1, reviews: 0, topics: 1 })).toBeNull()
    expect(normalizeDeckExport(null)).toBeNull()
  })
})
