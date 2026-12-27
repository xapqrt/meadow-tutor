import { describe, expect, it } from "vitest"
import { normalizeWhatIf } from "../src/SarvamWhatIf"

describe("normalizeWhatIf", () => {
  it("keeps a well-formed preview", () => {
    const n = normalizeWhatIf({
      key: "Optics::lens",
      current: { interval_days: 3, ease: 2.5, reps: 2 },
      previews: {
        again: { interval_days: 0, ease: 2.3, relearn: true },
        hard: { interval_days: 1, ease: 2.3, relearn: true },
        good: { interval_days: 8, ease: 2.5, relearn: false },
        easy: { interval_days: 8, ease: 2.6, relearn: false },
      },
    })
    expect(n).not.toBeNull()
    expect(n!.previews.good.interval_days).toBe(8)
    expect(n!.previews.again.relearn).toBe(true)
    expect(n!.current.reps).toBe(2)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeWhatIf({ key: "k", current: { interval_days: -1, ease: 2.5, reps: 0 }, previews: {} })).toBeNull()
    expect(normalizeWhatIf({ key: "k", current: { interval_days: 1, ease: 2.5, reps: 0 }, previews: { good: { interval_days: -3, ease: 2.5, relearn: false } } })).toBeNull()
    expect(normalizeWhatIf({ key: "", current: { interval_days: 1, ease: 2.5, reps: 0 }, previews: {} })).toBeNull()
    expect(normalizeWhatIf({ key: "k", current: null, previews: {} })).toBeNull()
    expect(normalizeWhatIf(null)).toBeNull()
  })
})
