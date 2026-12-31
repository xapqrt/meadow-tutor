import { describe, expect, it } from "vitest"
import { formulaDagCountSuffix } from "./FormulaDAG"

describe("formulaDagCountSuffix", () => {
  it("names the formula count for the chapter it opens", () => {
    expect(formulaDagCountSuffix({ chapter: "Optics", roots: [{ id: "r1", name: "a", latex: "x", intuition: "i" }, { id: "r2", name: "b", latex: "y", intuition: "j" }], derived: [{ id: "d1", parent_id: "r1", name: "c", latex: "z", collapse_steps: ["s"], when_it_breaks: "w" }] })).toBe(" \u00b7 3 formulas")
  })

  it("stays bare when nothing is loaded", () => {
    expect(formulaDagCountSuffix(null)).toBe(null)
  })

  it("stays bare when the chapter has no formulas", () => {
    expect(formulaDagCountSuffix({ chapter: "X", roots: [], derived: [] })).toBe(null)
  })
})
