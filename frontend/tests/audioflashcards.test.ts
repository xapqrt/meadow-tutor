import { describe, expect, it } from "vitest"
import { normalizeAudioFlashcards } from "../src/SarvamAudioFlashcards"

describe("audio-flashcards adapter", () => {
  it("keeps rows with key + clip and drops the rest", () => {
    const n = normalizeAudioFlashcards({
      flashcards: [
        { key: "Optics::Thin lens formula", audio: { audio_base64: "bW9jaw==", format: "wav", speaker: "anushka" } },
        { key: "", audio: { audio_base64: "x", format: "wav" } },
        { key: "no-clip" },
        { key: "bad-format", audio: { audio_base64: "x", format: 7 } },
        "junk",
      ],
    })
    expect(n.flashcards).toEqual([
      { key: "Optics::Thin lens formula", audio: { audio_base64: "bW9jaw==", format: "wav" } },
    ])
  })
  it("returns empty on junk shapes", () => {
    expect(normalizeAudioFlashcards(null)).toEqual({ flashcards: [] })
    expect(normalizeAudioFlashcards({})).toEqual({ flashcards: [] })
    expect(normalizeAudioFlashcards({ flashcards: "nope" })).toEqual({ flashcards: [] })
  })
})
