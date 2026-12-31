import { describe, expect, it } from "vitest"
import { deckHeaderSuffix } from "./SarvamDeckStats"

describe("deckHeaderSuffix", () => {
  it("names the due count when the payload has one", () => {
    expect(deckHeaderSuffix(4)).toBe(" \u00b7 4 due")
  })
  it("stays a bare title with nothing due or nothing loaded", () => {
    expect(deckHeaderSuffix(0)).toBe(null)
    expect(deckHeaderSuffix(null)).toBe(null)
    expect(deckHeaderSuffix(undefined)).toBe(null)
  })
})
