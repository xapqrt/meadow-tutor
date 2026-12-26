import { describe, expect, test } from "vitest"
import { normalizeVideoLesson } from "../src/SarvamVideoLesson"

describe("video lesson adapter", () => {
  test("keeps good rows and defaults minutes", () => {
    const n = normalizeVideoLesson({ topic: "thermodynamics", hook: "hi", beats: [
      { chapter: "Hook", script: "one line" },
    ]})
    expect(n?.beats).toHaveLength(1)
    expect(n?.minutes).toBe(6)
    expect(n?.hook).toBe("hi")
  })
  test("drops junk rows and rejects empty payloads", () => {
    const n = normalizeVideoLesson({ topic: "t", beats: [
      null,
      { chapter: "", script: "x" },
      { chapter: "Core", script: "" },
      { chapter: "Recap", script: "ok" },
      "nope",
    ]})
    expect(n?.beats.map((b) => b.chapter)).toEqual(["Recap"])
    expect(normalizeVideoLesson(null)).toBeNull()
    expect(normalizeVideoLesson({})).toBeNull()
    expect(normalizeVideoLesson({ topic: "t", beats: [] })).toBeNull()
  })
})
