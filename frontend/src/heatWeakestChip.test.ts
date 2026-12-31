import { describe, it, expect } from "vitest"
import { heatWeakestChip } from "./SarvamHeatmap"

describe("heatWeakestChip", () => {
  it("shows the chip on the weakest row", () => {
    expect(heatWeakestChip(true)).toBe("Weakest")
  })
  it("shows nothing on other rows", () => {
    expect(heatWeakestChip(false)).toBeNull()
  })
})
