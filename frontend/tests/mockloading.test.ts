import { describe, expect, it } from "vitest"
import { mockLoadingStatus } from "../src/SarvamMockTest"

describe("mockLoadingStatus", () => {
  it("names the build while the paper is still building", () => {
    expect(mockLoadingStatus(false, false)).toBe("Building your mock paper…")
  })

  it("names the scoring while the sample round is being scored", () => {
    expect(mockLoadingStatus(true, false)).toBe("Scoring your sample answers…")
  })

  it("goes quiet once the postmortem is on screen", () => {
    expect(mockLoadingStatus(true, true)).toBe("")
  })

  it("goes quiet on the impossible state pair", () => {
    expect(mockLoadingStatus(false, true)).toBe("")
  })
})
