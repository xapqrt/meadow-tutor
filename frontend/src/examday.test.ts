import { describe, it, expect } from "vitest"
import { normalizeCram, examDayHeadline } from "./SarvamExamDay"

describe("normalizeCram", () => {
  it("keeps a real exam target", () => {
    expect(normalizeCram({ exam: "Physics final", days_left: 3 })).toEqual({ exam: "Physics final", days_left: 3 })
  })
  it("passes an exam with no date through", () => {
    expect(normalizeCram({ exam: "Physics final", days_left: null })).toEqual({ exam: "Physics final", days_left: null })
  })
  it("rejects an empty readback", () => {
    expect(normalizeCram({ exam: null, days_left: null })).toBe(null)
  })
  it("rejects negative days", () => {
    expect(normalizeCram({ exam: "X", days_left: -1 })).toBe(null)
  })
})

describe("examDayHeadline", () => {
  it("counts down in days", () => {
    expect(examDayHeadline({ exam: "Physics final", days_left: 3 })).toBe("Physics final is in 3 days")
  })
  it("uses the singular for one day", () => {
    expect(examDayHeadline({ exam: "Physics final", days_left: 1 })).toBe("Physics final is in 1 day")
  })
  it("says today on exam day", () => {
    expect(examDayHeadline({ exam: "Physics final", days_left: 0 })).toBe("Physics final: today")
  })
  it("flags a missing date", () => {
    expect(examDayHeadline({ exam: null, days_left: null })).toBe("Your exam: no date set yet")
  })
})
