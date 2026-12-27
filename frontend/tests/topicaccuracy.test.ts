import { describe, expect, it } from "vitest"
import { normalizeTopicAccuracy } from "../src/SarvamTopicAccuracy"

// The topic-accuracy adapter feeds the weakest-first recall rows on the desk.
describe("normalizeTopicAccuracy", () => {
  it("keeps well-formed topics and totals the review count", () => {
    const n = normalizeTopicAccuracy({ topics: [
      { topic: "Optics", reviews: 10, recalled: 9, accuracy: 90 },
      { topic: "Thermodynamics", reviews: 4, recalled: 1, accuracy: 25 },
    ], reviews: 14 })
    expect(n).not.toBeNull()
    expect(n && n.topics[0].topic).toBe("Optics")
    expect(n && n.reviews).toBe(14)
  })

  it("drops malformed rows and rejects bad ranges", () => {
    expect(normalizeTopicAccuracy({ topics: [{ topic: "Optics", reviews: 3, recalled: 9, accuracy: 90 }], reviews: 3 })).toEqual({ topics: [], reviews: 3 })
    expect(normalizeTopicAccuracy({ topics: "junk", reviews: 1 })).toBeNull()
    expect(normalizeTopicAccuracy(null)).toBeNull()
  })
})
