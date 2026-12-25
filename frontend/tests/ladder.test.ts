import { describe, expect, it } from "vitest"
import { normalizeLadder } from "../src/SarvamLadder"

// The ladder adapter: the mock and the live Sarvam reply flow through this same path,
// so junk shapes must degrade to null, never a crash.
describe("normalizeLadder", () => {
  it("maps the three levels", () => {
    const n = normalizeLadder({
      topic: "Newton's laws",
      ladder: { eli5: "Push!", eli15: "F = ma.", jee: "Consider a non-inertial frame..." },
    })
    expect(n).toEqual({ topic: "Newton's laws", eli5: "Push!", eli15: "F = ma.", jee: "Consider a non-inertial frame..." })
  })

  it("keeps a level missing from the reply and drops an empty ladder", () => {
    const n = normalizeLadder({ topic: "T", ladder: { eli5: "x", eli15: 5, jee: null } })
    expect(n).toEqual({ topic: "T", eli5: "x", eli15: "", jee: "" })
    expect(normalizeLadder(null)).toBe(null)
    expect(normalizeLadder({})).toBe(null)
    expect(normalizeLadder({ topic: "T", ladder: "nope" })).toBe(null)
    expect(normalizeLadder({ topic: "T", ladder: { eli5: 1, eli15: [], jee: {} } })).toBe(null)
  })
})
