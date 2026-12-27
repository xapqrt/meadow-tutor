import { describe, expect, it } from "vitest"
import { bossMult, onCorrect, onWrong, shortHit } from "../src/SarvamBossBattle"

describe("boss battle scoring", () => {
  it("combo multiplier grows the score", () => {
    let s = { score: 0, combo: 0, lives: 3 }
    s = onCorrect(s)
    expect(s.score).toBe(100)
    s = onCorrect(s)
    expect(s.score).toBe(225)
    expect(bossMult(4)).toBe(2)
    expect(bossMult(8)).toBe(3)
  })
  it("a wrong answer costs a life and resets the combo", () => {
    const s = onCorrect({ score: 100, combo: 1, lives: 3 })
    const w = onWrong(s)
    expect(w).toEqual({ score: 225, combo: 0, lives: 2 })
  })
  it("shortHit needs 60 percent of the content words", () => {
    expect(shortHit("velocity is displacement over time", "velocity is displacement")).toBe(true)
    expect(shortHit("mitochondria is the powerhouse of the cell", "chloroplast does photosynthesis")).toBe(false)
    expect(shortHit("force equals mass times acceleration", "")).toBe(false)
  })
})
