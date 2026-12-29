import { describe, expect, it } from "vitest"
import { normalizeStt } from "./sttfallback"

describe("normalizeStt", () => {
  it("reads a mock stt payload", () => {
    const r = normalizeStt({ text: "Mock transcript: main samajh gaya, ek doubt hai.", mock: true, provider: "mock" })
    expect(r).toEqual({ text: "Mock transcript: main samajh gaya, ek doubt hai.", mock: true, provider: "mock" })
  })
  it("reads a live payload without the mock flag", () => {
    const r = normalizeStt({ text: "photosynthesis", provider: "live" })
    expect(r).toEqual({ text: "photosynthesis", mock: false, provider: "live" })
  })
  it("rejects junk", () => {
    expect(normalizeStt(null)).toBeNull()
    expect(normalizeStt({ text: 42 })).toBeNull()
    expect(normalizeStt({})).toBeNull()
  })
})
