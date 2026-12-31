import { describe, it, expect } from "vitest"
import { normalizeCram, examDayHeadline, weakestSubjectLine } from "./SarvamExamDay"

describe("normalizeCram", () => {
  it("keeps a real exam target", () => {
    expect(normalizeCram({ exam: "Physics final", days_left: 3 })).toEqual({ exam: "Physics final", days_left: 3, hours_left: null })
  })
  it("passes an exam with no date through", () => {
    expect(normalizeCram({ exam: "Physics final", days_left: null })).toEqual({ exam: "Physics final", days_left: null, hours_left: null })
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
    expect(examDayHeadline({ exam: "Physics final", days_left: 0, hours_left: 5 }))
      .toBe("Physics final: today, starts in ~5h")
  })
  it("flags a missing date", () => {
    expect(examDayHeadline({ exam: null, days_left: null })).toBe("Your exam: no date set yet")
  })
})

describe("weakestSubjectLine", () => {
  it("names the lowest-pct subject", () => {
    expect(weakestSubjectLine([{ subject: "chemistry", total: 5, right: 2, pct: 40 }, { subject: "maths", total: 5, right: 5, pct: 100 }])).toBe("Weakest: chemistry 40%")
  })
  it("is null with no accuracy rows", () => {
    expect(weakestSubjectLine([])).toBeNull()
    expect(weakestSubjectLine([{ subject: "physics", total: 4, right: 4, pct: 100 }])).toBe("Weakest: physics 100%")
  })
})

describe("normalizeCram hours_left", () => {
  it("passes hours through when the exam is today", () => {
    const n = normalizeCram({ exam: "JEE", days_left: 0, hours_left: 7 })
    expect(n?.days_left).toBe(0)
    expect(n?.hours_left).toBe(7)
  })
  it("omits hours when the backend does not send them", () => {
    const n = normalizeCram({ exam: "JEE", days_left: 3 })
    expect(n?.days_left).toBe(3)
    expect(n?.hours_left ?? null).toBeNull()
  })
})
