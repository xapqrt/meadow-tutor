import { describe, expect, it } from "vitest"
import { timingSeconds } from "./SarvamMockTest"

describe("card: per-question seconds capture", () => {
  it("first pick to submit, whole seconds", () => {
    expect(timingSeconds({ q1: 1000, q2: 35000 }, 61000)).toEqual({ q1: 60, q2: 26 })
  })
  it("empty starts stay empty", () => {
    expect(timingSeconds({}, 1000)).toEqual({})
    expect(timingSeconds(null, 1000)).toEqual({})
  })
})
