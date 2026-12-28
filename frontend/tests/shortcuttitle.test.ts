import { describe, expect, it } from "vitest"
import { shortcutTitle } from "../src/todayShortcuts"

describe("shortcutTitle", () => {
  it("names the number key for cards 1-9", () => {
    expect(shortcutTitle(0)).toBe("Press 1 to jump here")
    expect(shortcutTitle(8)).toBe("Press 9 to jump here")
  })
  it("returns no tooltip outside the 1-9 range", () => {
    expect(shortcutTitle(9)).toBeUndefined()
    expect(shortcutTitle(-1)).toBeUndefined()
  })
})
