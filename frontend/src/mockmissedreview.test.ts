import { describe, expect, it } from "vitest"
import { missedSubjectsText, normalizeMockPostmortem, reviewMissedAria } from "./SarvamMockTest"

describe("missedSubjectsText", () => {
  it("returns null when nothing missed or the map is empty", () => {
    expect(missedSubjectsText(null)).toBeNull()
    expect(missedSubjectsText(undefined)).toBeNull()
    expect(missedSubjectsText({ missed_subjects: {} })).toBeNull()
    expect(missedSubjectsText({ missed_subjects: { physics: 0 } })).toBeNull()
  })

  it("joins subjects with counts, biggest first then alphabetical", () => {
    expect(missedSubjectsText({ missed_subjects: { maths: 1, physics: 2 } })).toBe("physics (2), maths (1)")
    expect(missedSubjectsText({ missed_subjects: { chem: 1, maths: 1 } })).toBe("chem (1), maths (1)")
  })
})

describe("reviewMissedAria", () => {
  it("names the subjects for the screen reader and stays null when clean", () => {
    expect(reviewMissedAria({ missed_subjects: { physics: 2 } })).toBe("Open the review queue, misses by subject: physics (2)")
    expect(reviewMissedAria({ missed_subjects: {} })).toBeNull()
  })
})

describe("normalizeMockPostmortem missed_subjects", () => {
  it("keeps numeric subject counts and drops junk entries", () => {
    const pm = normalizeMockPostmortem({ score: 2, max: 8, per_subject: {}, missed_subjects: { physics: 2, chem: "x", "": 1 } })
    expect(pm?.missed_subjects).toEqual({ physics: 2 })
  })

  it("leaves missed_subjects undefined when absent or not an object", () => {
    expect(normalizeMockPostmortem({ score: 2, max: 8, per_subject: {} })?.missed_subjects).toBeUndefined()
    expect(normalizeMockPostmortem({ score: 2, max: 8, per_subject: {}, missed_subjects: "no" })?.missed_subjects).toBeUndefined()
  })
})
