import { describe, expect, it } from "vitest"
import { drillSizeLine } from "./SarvamVoiceAnswer"

describe("card: voice drill-size line", () => {
  it("shows the judge-known run length", () => {
    expect(drillSizeLine(0, 8)).toBe("card 1 of 8")
    expect(drillSizeLine(7, 8)).toBe("card 8 of 8")
  })
})
