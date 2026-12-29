import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from "vitest"

const SRC = fileURLToPath(new URL('../src', import.meta.url))
import { normalizeConfusion } from "../src/SarvamConfusionPairs"

describe("normalizeConfusion", () => {
  it("accepts a well-formed payload", () => {
    const d = normalizeConfusion({ pairs: [{ topics: ["Optics", "Refraction"], shared_questions: 1 }], total: 1 })
    expect(d).not.toBeNull()
    expect(d!.total).toBe(1)
    expect(d!.pairs[0].topics).toEqual(["Optics", "Refraction"])
    expect(d!.pairs[0].sharedQuestions).toBe(1)
  })

  it("accepts an empty pairs list", () => {
    expect(normalizeConfusion({ pairs: [], total: 0 })).toEqual({ pairs: [], total: 0 })
  })

  it("rejects malformed shapes", () => {
    expect(normalizeConfusion(null)).toBeNull()
    expect(normalizeConfusion({})).toBeNull()
    expect(normalizeConfusion({ pairs: "no", total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A"], shared_questions: 1 }], total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A", "B"], shared_questions: 0 }], total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A", 5], shared_questions: 1 }], total: 1 })).toBeNull()
    expect(normalizeConfusion({ pairs: [{ topics: ["A", "B"] }], total: 1 })).toBeNull()
  })
})

// Card 52: the confused-topics card must explain itself when no pairs share
// questions. The empty-state branch landed with the card (96bc4e4) unguarded;
// this pins it so it never goes missing.
describe("confused-topics empty state", () => {
  const src = readFileSync(join(SRC, "SarvamConfusionPairs.tsx"), "utf8")

  it("shows the explain copy when zero pairs share questions", () => {
    expect(src).toContain("No cross-topic stumbles yet")
    expect(src).toContain("d.pairs.length > 0 ? (")
  })
})

// Card 63: the empty state links straight to the weakest-topic drill.
describe("confused-topics empty-state drill link", () => {
  const src = readFileSync(join(SRC, "SarvamConfusionPairs.tsx"), "utf8")

  it("links the empty state to the drill card", () => {
    expect(src).toContain("Open the weakest-topic drill")
    expect(src).toContain('jumpTo(Math.max(0, JUMP_LABELS.indexOf("Drill")))')
    expect(src).toContain('from "./jumpnav"')
  })
})
