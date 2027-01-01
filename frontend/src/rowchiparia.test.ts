import { describe, expect, it } from "vitest"
import { costliestMissTitle, deltaChipTitle, paceChipTitle, qidTimingChipTitle, weakChipTitle } from "./SarvamMockTest"

// 1430 fire (row-chip aria card): the history row chips now speak their titles
// to screen readers too. Each chip aria-label reuses its title helper, so the
// helper must return a non-empty string whenever the chip renders at all.
describe("history row chip aria sources are non-empty when they render", () => {
  it("weak chip aria names the weakest subject", () => {
    expect(weakChipTitle({ name: "JEE Mock 3", weakest_subject: "Physics" }, "Physics", 5, 31)).toContain("Weakest subject in JEE Mock 3: Physics")
  })
  it("costliest chip aria names the lowest-marked miss", () => {
    expect(costliestMissTitle([{ id: "q1", subject: "physics", marks: 0, question: "state X" }], "JEE Mock Test")).toContain("Lowest-marked missed question")
  })
  it("pace chip aria states the time budget used", () => {
    expect(paceChipTitle({ elapsed_seconds: 1800, minutes: 45 })).toContain("Used 30 of the 45 min budget")
  })
  it("qid timing chip aria names fastest and slowest", () => {
    expect(qidTimingChipTitle({ fastest_qid: "Q3", slowest_qid: "Q17" })).toContain("Q3 was answered quickest")
  })
  it("delta chip aria states the change basis", () => {
    expect(deltaChipTitle({ name: "JEE Mock 3", delta_vs_prev: 4 })).toContain("Score change vs the previous mock in JEE Mock 3")
  })
})
