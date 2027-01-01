import { describe, expect, it } from "vitest"
import { mockQidTimingText, qidTimingChipTitle } from "./SarvamMockTest"

describe("mockQidTimingText", () => {
  it("names both ends when both are logged", () => {
    expect(mockQidTimingText({ fastest_qid: "q2", fastest_seconds: 5.5, slowest_qid: "q1", slowest_seconds: 40 })).toBe("fastest q2 (5.5s) \u00b7 slowest q1 (40.0s)")
  })
  it("renders the single end it has", () => {
    expect(mockQidTimingText({ fastest_qid: "q1", fastest_seconds: 12.4, slowest_qid: null, slowest_seconds: null })).toBe("fastest q1 (12.4s)")
  })
  it("null-safe without data", () => {
    expect(mockQidTimingText({ fastest_qid: null, fastest_seconds: null, slowest_qid: null, slowest_seconds: null })).toBeNull()
    expect(mockQidTimingText({ fastest_qid: "q1", fastest_seconds: null, slowest_qid: null, slowest_seconds: 3 })).toBeNull()
  })
})

describe("qidTimingChipTitle explains the timing basis (0745 fire)", () => {
  it("names both ends with what they mean", () => {
    expect(qidTimingChipTitle({ fastest_qid: "q2", slowest_qid: "q1" })).toBe("Time per question from that mock own answers: q2 was answered quickest; q1 took the longest")
  })
  it("stays single-sided when one end is missing and null when neither", () => {
    expect(qidTimingChipTitle({ fastest_qid: "q3", slowest_qid: null })).toBe("Time per question from that mock own answers: q3 was answered quickest")
    expect(qidTimingChipTitle({ fastest_qid: null, slowest_qid: null })).toBeNull()
  })
})
