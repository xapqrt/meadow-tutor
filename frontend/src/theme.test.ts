import { describe, expect, it } from "vitest"
import { initialTheme, storedTheme, toggleTheme } from "./theme"

describe("storedTheme", () => {
  it("accepts only the two real themes", () => {
    expect(storedTheme("dark")).toBe("dark")
    expect(storedTheme("light")).toBe("light")
    expect(storedTheme("bogus")).toBeNull()
    expect(storedTheme(null)).toBeNull()
  })
})

describe("initialTheme", () => {
  it("follows the OS preference when nothing is stored", () => {
    expect(initialTheme(null, false)).toBe("light")
    expect(initialTheme(null, true)).toBe("dark")
  })
  it("an explicit choice beats the OS preference", () => {
    expect(initialTheme("light", true)).toBe("light")
    expect(initialTheme("dark", false)).toBe("dark")
  })
})

describe("toggleTheme", () => {
  it("flips between light and dark", () => {
    expect(toggleTheme("light")).toBe("dark")
    expect(toggleTheme("dark")).toBe("light")
  })
})
