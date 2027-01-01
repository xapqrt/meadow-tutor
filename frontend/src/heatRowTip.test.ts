import { describe, it, expect } from "vitest"
import { heatRowTip } from "./SarvamHeatmap"

describe("heatRowTip", () => {
  it("names the risk share of the tracked total", () => {
    expect(heatRowTip(37, 110)).toBe("37 pts, 34% of tracked risk")
  })
  it("stays sane with an empty total", () => {
    expect(heatRowTip(37, 0)).toBe("37 pts, 0% of tracked risk")
  })
})
