import { describe, expect, it } from "vitest"
import { drillRevisitsNext, drillRevisitLine } from "./SarvamDrill"

describe("drillRevisitLine", () => {
  it("names the flunked cards by topic in first-seen order", () => {
    expect(drillRevisitLine([{ id: "a", topic: "Optics" }, { id: "b", topic: "Kinematics" }, { id: "c", topic: "Optics" }])).toBe("Revisit after this pass: Optics (2), Kinematics (1)")
  })

  it("stays null when nothing was flunked", () => {
    expect(drillRevisitLine([])).toBe(null)
  })

  it("sorts blank topics under unsorted", () => {
    expect(drillRevisitLine([{ id: "a", topic: "" }, { id: "b", topic: "  " }])).toBe("Revisit after this pass: unsorted (2)")
  })
})

describe("drillRevisitsNext", () => {
  it("adds on a miss and removes on a later got, one entry per card", () => {
    let state: { id: string; topic: string }[] = []
    state = drillRevisitsNext(state, { id: "a", topic: "Optics", question: "q", answer: "x" }, false)
    expect(state).toEqual([{ id: "a", topic: "Optics" }])
    state = drillRevisitsNext(state, { id: "a", topic: "Optics", question: "q", answer: "x" }, false)
    expect(state).toEqual([{ id: "a", topic: "Optics" }])
    state = drillRevisitsNext(state, { id: "a", topic: "Optics", question: "q", answer: "x" }, true)
    expect(state).toEqual([])
  })
})
