import { describe, expect, it } from "vitest"
import { BREAK_SECS, FOCUS_SECS, focusPct, fmtFocus, tickFocus, type FocusState } from "../src/SarvamFocusTimer"

const st = (o: Partial<FocusState> = {}): FocusState => ({
  mode: "focus", secsLeft: FOCUS_SECS, sessions: 0, running: false, ...o,
})

describe("tickFocus", () => {
  it("does nothing while paused", () => {
    expect(tickFocus(st({ secsLeft: 10 }))).toEqual(st({ secsLeft: 10 }))
  })
  it("decrements while running", () => {
    expect(tickFocus(st({ secsLeft: 10, running: true })).secsLeft).toBe(9)
  })
  it("flips to break and counts the session when focus ends", () => {
    const n = tickFocus(st({ secsLeft: 1, sessions: 2, running: true }))
    expect(n.mode).toBe("break")
    expect(n.secsLeft).toBe(BREAK_SECS)
    expect(n.sessions).toBe(3)
    expect(n.running).toBe(true)
  })
  it("flips back to focus without counting a session after a break", () => {
    const n = tickFocus(st({ mode: "break", secsLeft: 1, sessions: 1, running: true }))
    expect(n.mode).toBe("focus")
    expect(n.secsLeft).toBe(FOCUS_SECS)
    expect(n.sessions).toBe(1)
  })
})

describe("fmtFocus / focusPct", () => {
  it("formats mm:ss with a padded second", () => {
    expect(fmtFocus(65)).toBe("1:05")
    expect(fmtFocus(FOCUS_SECS)).toBe("25:00")
  })
  it("progress is 0 at start and 100 at the last tick", () => {
    expect(focusPct(st())).toBe(0)
    expect(focusPct(st({ secsLeft: 1, running: true }))).toBe(100)
  })
})
