import { describe, expect, it } from "vitest"
import { normalizeImportResult } from "../src/SarvamDeckImport"

describe("normalizeImportResult", () => {
  it("keeps a well-formed import result", () => {
    const n = normalizeImportResult({ added: 2, skipped: 1, total: 5 })
    expect(n).not.toBeNull()
    expect(n!.added).toBe(2)
    expect(n!.skipped).toBe(1)
    expect(n!.total).toBe(5)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeImportResult({ added: -1, skipped: 0, total: 0 })).toBeNull()
    expect(normalizeImportResult({ added: 1.5, skipped: 0, total: 1 })).toBeNull()
    expect(normalizeImportResult({ added: 1, skipped: 0 })).toBeNull()
    expect(normalizeImportResult("ok")).toBeNull()
    expect(normalizeImportResult(null)).toBeNull()
  })
})
