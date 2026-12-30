import { describe, it, expect } from "vitest"
import { retryMissedLabel, retryMissedAria, normalizeMockPostmortem } from "../src/SarvamMockTest"

describe("retry missed chip", () => {
  it("labels the count of missed questions", () => {
    expect(retryMissedLabel(3)).toBe("Retry the 3 you missed")
  })
  it("no chip when nothing was missed", () => {
    expect(retryMissedLabel(0)).toBeNull()
    expect(retryMissedLabel(-2)).toBeNull()
    expect(retryMissedLabel(undefined)).toBeNull()
  })
  it("aria says where the tap lands", () => {
    expect(retryMissedAria(2)).toContain("last mock")
    expect(retryMissedAria(0)).toBeNull()
  })
  it("postmortem carries the missed count", () => {
    const n = normalizeMockPostmortem({ score: 4, max: 8, per_subject: { physics: { score: 4, max: 8 } }, missed_count: 2 })
    expect(n?.missed_count).toBe(2)
    const z = normalizeMockPostmortem({ score: 8, max: 8, per_subject: { physics: { score: 8, max: 8 } } })
    expect(z?.missed_count).toBeUndefined()
  })
})
