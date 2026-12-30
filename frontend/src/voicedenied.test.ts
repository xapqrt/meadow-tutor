import { describe, it, expect } from "vitest"
import { MIC_DENIED_HINT } from "./useVoiceLive"

describe("mic-denied hint", () => {
  it("names where to allow the mic, not just the browser", () => {
    expect(MIC_DENIED_HINT).toContain("denied")
    expect(MIC_DENIED_HINT).toContain("lock icon")
    expect(MIC_DENIED_HINT).toContain("address bar")
    expect(MIC_DENIED_HINT).not.toBe("Microphone access was denied. Allow mic access in your browser to talk.")
  })
})
