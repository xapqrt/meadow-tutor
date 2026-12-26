import { describe, expect, it } from "vitest"
import { copyText } from "../src/clipboard"

describe("copyText", () => {
  it("returns false instead of throwing when no clipboard and no DOM exist", async () => {
    expect(await copyText("PV = nRT")).toBe(false)
  })
  it("always resolves to a boolean, empty input included", async () => {
    expect(typeof (await copyText(""))).toBe("boolean")
  })
})
