import { describe, expect, it } from "vitest"
import { COMPOSER_PRESETS } from "./SarvamSessionComposer"

describe("COMPOSER_PRESETS", () => {
  it("offers the 10/20/30 presets the queue card names", () => {
    for (const m of [10, 20, 30]) expect(COMPOSER_PRESETS).toContain(m)
  })
  it("keeps the existing 40/60 presets alongside them, ascending, no dupes", () => {
    expect(COMPOSER_PRESETS).toEqual([10, 20, 30, 40, 60])
  })
})
