import { describe, expect, it } from "vitest"
import { mistakeReplayTopicLine, type MRCard } from "./SarvamMistakeReplay"

function card(topic: string, lapses: number): MRCard {
  return { key: topic + lapses, topic, question: "q", answer: "a", lapsed_at: null, lapses, reviews: 2 }
}

describe("mistakeReplayTopicLine", () => {
  it("names the topic with the most summed lapses", () => {
    expect(mistakeReplayTopicLine([card("Kinematics", 2), card("Optics", 1)])).toBe("Most lapses on this list: Kinematics (2 laps)")
  })

  it("sums across several cards of one topic", () => {
    expect(mistakeReplayTopicLine([card("Optics", 1), card("Kinematics", 1), card("Kinematics", 2)])).toBe("Most lapses on this list: Kinematics (3 laps)")
  })

  it("stays null on a tie", () => {
    expect(mistakeReplayTopicLine([card("Optics", 1), card("Kinematics", 1)])).toBe(null)
  })

  it("stays null on an empty list", () => {
    expect(mistakeReplayTopicLine([])).toBe(null)
  })
})
