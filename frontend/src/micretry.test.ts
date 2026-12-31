import { describe, expect, it } from "vitest"
import { isMicMessage } from "./SarvamVoiceAnswer"

describe("isMicMessage", () => {
  it("offers Try-again for mic failures only", () => {
    expect(isMicMessage("microphone unavailable, type the answer instead")).toBe(true)
    expect(isMicMessage("could not start listening")).toBe(true)
  })
  it("never offers Try-again for transcription or scoring errors", () => {
    expect(isMicMessage("transcription failed")).toBe(false)
    expect(isMicMessage("no transcript came back")).toBe(false)
  })
})
