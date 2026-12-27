import { describe, expect, it } from "vitest"
import { normalizeRecentMistakes } from "../src/SarvamMistakes"

// The recent-mistakes adapter feeds the to-deck buttons in the analyzer card.
describe("normalizeRecentMistakes", () => {
  it("keeps well-formed rows, newest first payload order preserved", () => {
    const rows = normalizeRecentMistakes({ items: [
      { topic: "Optics", question: "snell law?", my: "n1=n2", correct: "n1 sin t1 = n2 sin t2", ts: "2026-12-27T06:40:00+00:00" },
      { topic: "Kinematics", question: "v=u+at?", my: "", correct: "yes", ts: "2026-12-26T05:00:00+00:00" },
    ] })
    expect(rows).toHaveLength(2)
    expect(rows[0].topic).toBe("Optics")
    expect(rows[1].correct).toBe("yes")
  })

  it("drops malformed rows and keeps the rest", () => {
    expect(normalizeRecentMistakes({ items: [{ topic: "Optics" }, null, "junk"] })).toEqual([])
    expect(normalizeRecentMistakes(null)).toEqual([])
  })
})
