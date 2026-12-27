import { describe, expect, it } from "vitest"
import { normalizeDrill } from "./SarvamDrill"

describe("voice answer cram strip", () => {
  it("keeps the cram flag from the drill response", () => {
    const d = normalizeDrill({ topic: "Kinematics", total: 1, cram: true, cards: [{ id: "c1", topic: "Kinematics", question: "q", answer: "a" }] })
    expect(d && d.cram).toBe(true)
  })
  it("reads no strip when cram is absent", () => {
    const d = normalizeDrill({ topic: "Kinematics", total: 1, cards: [] })
    expect(d && d.cram).toBe(false)
  })
})
