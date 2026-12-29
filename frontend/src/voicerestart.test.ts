import { describe, it, expect } from "vitest"
import { restartDrill } from "./SarvamVoiceAnswer"
import type { DrillCard } from "./SarvamDrill"

const deck: DrillCard[] = [
  { id: "c1", topic: "Optics", question: "Q1", answer: "A1" },
  { id: "c2", topic: "Optics", question: "Q2", answer: "A2" },
]

describe("restartDrill", () => {
  it("resets progress and keeps the same deck", () => {
    const next = restartDrill(deck)
    expect(next).toEqual({ idx: 0, grade: null, typed: "" })
  })
  it("refuses when no drill is loaded", () => {
    expect(restartDrill(null)).toBeNull()
    expect(restartDrill([])).toBeNull()
  })
})
