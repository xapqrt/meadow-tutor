import { describe, expect, it } from "vitest"
import { mockStreakBreak } from "./SarvamMockTest"

const t = (d: number | null) => ({ delta_vs_prev: d })

describe("mockStreakBreak", () => {
  it("stays silent while the improving streak holds", () => {
    expect(mockStreakBreak([t(0), t(1.5), t(0.2)])).toBeNull()
  })
  it("stays silent with fewer than two scored mocks", () => {
    expect(mockStreakBreak([t(2)])).toBeNull()
    expect(mockStreakBreak([t(null), t(-1)])).toBeNull()
  })
  it("stays silent when the break ends fewer than two up mocks", () => {
    expect(mockStreakBreak([t(0), t(-1)])).toBeNull()
    expect(mockStreakBreak([t(-1), t(-2)])).toBeNull()
  })
  it("names what changed when a real up-streak breaks", () => {
    expect(mockStreakBreak([t(0), t(1), t(-2)])).toContain("up-streak broken after 2 up mocks")
    expect(mockStreakBreak([t(0), t(1), t(-2)])).toContain("down 2.0 from prev")
  })
  it("counts longer streaks", () => {
    expect(mockStreakBreak([t(0.5), t(1), t(1), t(-3.4)])).toContain("after 3 up mocks")
    expect(mockStreakBreak([t(0.5), t(1), t(1), t(-3.4)])).toContain("down 3.4 from prev")
  })
})
