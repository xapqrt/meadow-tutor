import { describe, expect, it } from "vitest"
import { goalTapFill } from "../src/goaltap"

describe("goalTapFill (MT-0730-01: today goal empty-state tap-to-fill)", () => {
  it("fills the input from the example when it is empty", () => {
    expect(goalTapFill("", "Finish optics + 20 CTS")).toBe("Finish optics + 20 CTS")
    expect(goalTapFill("   ", "Finish optics + 20 CTS")).toBe("Finish optics + 20 CTS")
  })
  it("keeps text the student already typed", () => {
    expect(goalTapFill("my own goal", "Finish optics + 20 CTS")).toBe("my own goal")
  })
})
