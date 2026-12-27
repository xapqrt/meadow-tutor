import { describe, expect, it } from "vitest"
import { normalizeTopicMastery } from "../src/SarvamTopicMastery"

describe("normalizeTopicMastery", () => {
  it("keeps a well-formed mastery list", () => {
    const n = normalizeTopicMastery({
      topics: [
        { topic: "Optics", cards: 3, seen: 2, mastery_pct: 66.7, avg_interval_days: 3.5, lapses: 1 },
        { topic: "untagged", cards: 1, seen: 0, mastery_pct: 0, avg_interval_days: 0, lapses: 0 },
      ],
      total_cards: 4,
      total_seen: 2,
    })
    expect(n).not.toBeNull()
    expect(n!.topics[0].mastery_pct).toBe(66.7)
    expect(n!.total_seen).toBe(2)
    expect(n!.topics.length).toBe(2)
  })

  it("drops malformed replies instead of crashing the desk", () => {
    expect(normalizeTopicMastery({ topics: [{ topic: "T", cards: 1, seen: 2, mastery_pct: 0, avg_interval_days: 0, lapses: 0 }], total_cards: 1, total_seen: 2 })).toBeNull()
    expect(normalizeTopicMastery({ topics: [{ topic: "T", cards: 1, seen: 1, mastery_pct: 120, avg_interval_days: 0, lapses: 0 }], total_cards: 1, total_seen: 1 })).toBeNull()
    expect(normalizeTopicMastery({ topics: [{ topic: "", cards: 1, seen: 0, mastery_pct: 0, avg_interval_days: 0, lapses: 0 }], total_cards: 1, total_seen: 0 })).toBeNull()
    expect(normalizeTopicMastery({ topics: [], total_cards: -1, total_seen: 0 })).toBeNull()
    expect(normalizeTopicMastery({ topics: [], total_cards: 0 })).toBeNull()
    expect(normalizeTopicMastery(null)).toBeNull()
  })
})
