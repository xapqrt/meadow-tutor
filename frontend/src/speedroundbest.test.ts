import { describe, expect, it } from "vitest"
import { sessionBestNext } from "./SarvamSpeedRound"

describe("sessionBestNext", () => {
  it("keeps the higher score across rounds", () => {
    expect(sessionBestNext(6, 4)).toBe(6)
  })
  it("rises when a round beats it", () => {
    expect(sessionBestNext(6, 9)).toBe(9)
  })
})
