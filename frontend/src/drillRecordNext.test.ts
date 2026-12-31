import { describe, it, expect } from "vitest"
import { drillRecordNext } from "./SarvamDrill"

describe("drillRecordNext", () => {
  it("keeps the best-ever run", () => {
    expect(drillRecordNext(0, 1)).toBe(1)
    expect(drillRecordNext(5, 6)).toBe(6)
    expect(drillRecordNext(8, 3)).toBe(8)
  })
})
