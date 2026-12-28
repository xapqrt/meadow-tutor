import { describe, expect, it } from "vitest"
import { SAMPLE_PHOTO_URL, bytesToFile } from "../src/SarvamPhotoQuiz"

// The sample chip gives a judge a one-click photo-quiz demo with no camera:
// the bundled sample photo rides the exact same notes-quiz flow.

describe("sample photo lane", () => {
  it("points at the bundled sample image", () => {
    expect(SAMPLE_PHOTO_URL).toBe("/sample-notes.png")
  })

  it("wraps bytes in a named png File for the upload flow", () => {
    const f = bytesToFile(new Blob([new Uint8Array([1, 2, 3])]), "sample-notes.png")
    expect(f.name).toBe("sample-notes.png")
    expect(f.type).toBe("image/png")
  })

  it("falls back to png type when the blob has none", () => {
    const f = bytesToFile(new Blob([]), "x.png")
    expect(f.type).toBe("image/png")
  })
})
