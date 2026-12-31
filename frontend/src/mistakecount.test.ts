import { describe, expect, it } from "vitest"
import { mistakeReplayHeaderSuffix } from "./SarvamMistakeReplay"

describe("mistakeReplayHeaderSuffix", () => {
  it("names the total missed from the payload", () => {
    expect(mistakeReplayHeaderSuffix(12)).toBe(" \u00b7 12 missed")
  })

  it("keeps the count exact for a single card", () => {
    expect(mistakeReplayHeaderSuffix(1)).toBe(" \u00b7 1 missed")
  })

  it("stays bare when nothing is missed", () => {
    expect(mistakeReplayHeaderSuffix(0)).toBe(null)
  })

  it("stays bare when the payload has no total", () => {
    expect(mistakeReplayHeaderSuffix(undefined)).toBe(null)
  })
})
