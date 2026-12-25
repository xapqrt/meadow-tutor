import { describe, expect, it } from "vitest"
import { normalizeDailyAudio } from "../src/SarvamAudio"

describe("daily-audio adapter", () => {
  it("keeps lines, the audio clip and the source cards", () => {
    const n = normalizeDailyAudio({
      lines: ["Namaste!", "", "ek recap"],
      audio: { audio_base64: "bW9jaw==", format: "wav", speaker: "anushka" },
      cards: ["Thin lens formula", 7],
    })
    expect(n?.lines).toEqual(["Namaste!", "ek recap"])
    expect(n?.audio).toEqual({ audio_base64: "bW9jaw==", format: "wav" })
    expect(n?.cards).toEqual(["Thin lens formula"])
  })
  it("rejects junk and survives a missing clip", () => {
    expect(normalizeDailyAudio(null)).toBeNull()
    expect(normalizeDailyAudio({ lines: [], audio: null, cards: [] })).toBeNull()
    expect(normalizeDailyAudio({ lines: ["ok"], cards: [] })).toEqual({
      lines: ["ok"], audio: null, cards: [],
    })
  })
})
