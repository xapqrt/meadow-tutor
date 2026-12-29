import { describe, expect, it } from "vitest"
import { keyToOptionIndex, nextMockTarget, keyHintAria } from "../src/SarvamMockTest"

describe("keyboard mock answering", () => {
  it("maps keys 1-4 to option indexes, ignores everything else", () => {
    expect(keyToOptionIndex("1")).toBe(0)
    expect(keyToOptionIndex("4")).toBe(3)
    expect(keyToOptionIndex("5")).toBe(null)
    expect(keyToOptionIndex("0")).toBe(null)
    expect(keyToOptionIndex("a")).toBe(null)
    expect(keyToOptionIndex("F1")).toBe(null)
  })
  it("targets the first unanswered question in order", () => {
    const ids = ["a", "b", "c"]
    expect(nextMockTarget(ids, {})).toEqual({ id: "a", index: 0 })
    expect(nextMockTarget(ids, { a: 0 })).toEqual({ id: "b", index: 1 })
    expect(nextMockTarget(ids, { a: 0, b: 2, c: 1 })).toBe(null)
  })
  it("names the progress in the aria hint", () => {
    expect(keyHintAria({ id: "b", index: 1 }, 3)).toContain("question 2 of 3")
    expect(keyHintAria(null, 3)).toContain("answered")
  })
})
