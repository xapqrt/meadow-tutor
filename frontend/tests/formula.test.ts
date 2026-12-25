import { describe, expect, it } from "vitest"
import { normalizeDrill, isAnswerRight } from "../src/SarvamFormulaDrill"

// The drill adapter: mock and live Sarvam replies flow through this same path,
// so junk shapes must degrade to null, never a crash.
const drill = {
  topic: "Kinematics",
  items: [{ formula: "v = u + at", blanked: "v = u + ____", answer: "at", hint: "starts with 'a'" }],
}

describe("normalizeDrill", () => {
  it("maps a good drill shape", () => {
    expect(normalizeDrill(drill)).toEqual(drill)
  })

  it("rejects junk and empty drills", () => {
    expect(normalizeDrill(null)).toBe(null)
    expect(normalizeDrill({})).toBe(null)
    expect(normalizeDrill({ topic: "T", items: [] })).toBe(null)
    expect(normalizeDrill({ topic: "T", items: [{ blanked: "x", answer: "" }] })).toBe(null)
  })
})

describe("isAnswerRight", () => {
  it("ignores case and spacing", () => {
    const item = drill.items[0]
    expect(isAnswerRight(item, " AT ")).toBe(true)
    expect(isAnswerRight(item, "a t")).toBe(true)
    expect(isAnswerRight(item, "ut")).toBe(false)
  })
})
