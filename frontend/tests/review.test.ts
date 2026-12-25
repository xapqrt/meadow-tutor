import { describe, expect, it } from "vitest"
import { normalizeReviewDue } from "../src/SarvamReview"

// The review-session adapter: the due endpoint's reply flows through
// normalizeReviewDue before the desk card shows a single card.
describe("normalizeReviewDue", () => {
  it("keeps well-formed due cards", () => {
    const n = normalizeReviewDue({
      count: 2,
      cards: [
        { key: "Thermodynamics::what is entropy", topic: "Thermodynamics", question: "What is entropy?", answer: "a measure of disorder" },
        { key: "Kinematics::v = u + at", topic: "Kinematics", question: "State the first equation of motion.", answer: "v = u + at" },
      ],
    })
    expect(n).not.toBeNull()
    expect(n!.count).toBe(2)
    expect(n!.cards[0].key).toBe("Thermodynamics::what is entropy")
    expect(n!.cards[1].question).toBe("State the first equation of motion.")
  })

  it("drops malformed entries instead of crashing the desk", () => {
    expect(
      normalizeReviewDue({ cards: [null, { key: "", question: "x", answer: "y" }, { key: "k", question: "q", answer: "a" }] })!.count
    ).toBe(1)
    expect(normalizeReviewDue(null)).toBeNull()
    expect(normalizeReviewDue({ cards: "no" })).toBeNull()
  })
})
