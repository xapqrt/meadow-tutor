import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from "vitest"

const SRC = fileURLToPath(new URL('../src', import.meta.url))
import { normalizeMockPaper, normalizeMockPostmortem, normalizeMockDrill, postmortemSplitRows, splitRowAria, weaknessTopic, scoreGoalText } from "../src/SarvamMockTest"

// The mock-test adapter feeds the desk card: build a mixed paper, submit
// sample answers, show the postmortem. Keyless on the mock provider.
describe("normalizeMockPaper", () => {
  const paper = { name: "JEE Mock Test", minutes: 45, total_questions: 2, max_marks: 8, sections: [
    { subject: "physics", questions: [
      { id: "p1", question: "q1", options: ["a", "b"], answer_index: 1 },
      { id: "p2", question: "q2" },
      { id: "", question: "bad" },
      {},
    ] },
  ] }

  it("keeps well-formed papers and drops bad questions", () => {
    const n = normalizeMockPaper(paper)
    expect(n).not.toBeNull()
    expect(n && n.total_questions).toBe(2)
    expect(n && n.sections[0].questions.length).toBe(2)
    expect(n && n.sections[0].questions[0].options).toEqual(["a", "b"])
    expect(n && n.sections[0].questions[1].options).toBeNull()
  })

  it("rejects bad shapes", () => {
    expect(normalizeMockPaper(null)).toBeNull()
    expect(normalizeMockPaper({ total_questions: -1, sections: [] })).toBeNull()
    expect(normalizeMockPaper({ total_questions: 1, sections: "x" })).toBeNull()
    expect(normalizeMockPaper({ total_questions: 1, sections: [{}] })).toBeNull()
    expect(normalizeMockPaper({ total_questions: 1, sections: [{ subject: "p", questions: 5 }] })).toBeNull()
  })
})

describe("normalizeMockPostmortem", () => {
  it("keeps well-formed postmortems and rejects bad shapes", () => {
    const n = normalizeMockPostmortem({ score: 12, max: 36, minutes: 45, weakest_subject: "chemistry", drill_next: "weakest subject first: chemistry", per_subject: { chemistry: { score: 0, max: 12 }, junk: "x" } })
    expect(n && n.score).toBe(12)
    expect(n && Object.keys(n.per_subject).length).toBe(1)
    expect(normalizeMockPostmortem(null)).toBeNull()
    expect(normalizeMockPostmortem({ max: 10 })).toBeNull()
    expect(normalizeMockPostmortem({ score: 1, max: 2 })).toBeNull()
  })
})

describe("normalizeMockDrill", () => {
  it("keeps well-formed drills and drops bad questions", () => {
    const n = normalizeMockDrill({ subject: "chemistry", reason: "chronic weakest across 2 logged mock tests", trend: "down", questions: [
      { id: "c1", question: "q1", options: ["a", "b"], answer_index: 0 },
      { id: "", question: "bad" },
    ] })
    expect(n).not.toBeNull()
    expect(n && n.subject).toBe("chemistry")
    expect(n && n.questions.length).toBe(1)
    expect(n && n.trend).toBe("down")
  })

  it("rejects bad shapes", () => {
    expect(normalizeMockDrill(null)).toBeNull()
    expect(normalizeMockDrill({ subject: "", questions: [] })).toBeNull()
    expect(normalizeMockDrill({ subject: "maths", questions: "x" })).toBeNull()
    expect(normalizeMockDrill({ subject: "maths" })).toBeNull()
  })
})

import { normalizeMockHistory, mockSparkline } from "../src/SarvamMockTest"
import { chronicChip } from "../src/SarvamMockTest"

describe("normalizeMockHistory", () => {
  it("passes the mock date through and drops garbage", () => {
    const h = normalizeMockHistory({ tests: [{ name: "JEE Mock Test", score: 8, max: 12, date: "2026-12-28T20:30:00+00:00" }], count: 1 })
    expect(h?.tests[0].date).toBe("2026-12-28T20:30:00+00:00")
    const h2 = normalizeMockHistory({ tests: [{ name: "x", score: 1, max: 2, date: 42 }], count: 1 })
    expect(h2?.tests[0].date).toBeNull()
  })

  it("keeps well-formed history rows and drops bad ones", () => {
    const h = normalizeMockHistory({ tests: [
      { name: "JEE Mock Test", score: 8, max: 24, weakest_subject: "chemistry", delta_vs_prev: null },
      { name: null, score: "x", max: 24, weakest_subject: "physics", delta_vs_prev: 1.5 },
    ], count: 2, chronic_weakest: "chemistry", trend: "up" })
    expect(h).not.toBeNull()
    expect(h!.count).toBe(2)
    expect(h!.tests).toHaveLength(2)
    expect(h!.tests[0].score).toBe(8)
    expect(h!.tests[1].score).toBeNull()
    expect(h!.chronic_weakest).toBe("chemistry")
    expect(h!.trend).toBe("up")
  })
  it("returns null on malformed payloads", () => {
    expect(normalizeMockHistory(null)).toBeNull()
    expect(normalizeMockHistory({ tests: "no", count: -1 })).toBeNull()
    expect(normalizeMockHistory({ tests: [], count: 0 })).not.toBeNull()
  })
})

describe("postmortemSplitRows", () => {
  it("builds one clamped row per subject and flags the weakest", () => {
    const pm = normalizeMockPostmortem({ score: 14, max: 24, minutes: 45, weakest_subject: "chemistry", drill_next: "", per_subject: { physics: { score: 8, max: 8 }, chemistry: { score: 6, max: 16 } } })
    const rows = postmortemSplitRows(pm)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toEqual({ subject: "physics", score: 8, max: 8, pct: 100, weakest: false })
    expect(rows[1] && rows[1].pct).toBe(38)
    expect(rows[1] && rows[1].weakest).toBe(true)
  })
  it("returns nothing without a postmortem", () => {
    expect(postmortemSplitRows(null)).toEqual([])
  })
})

describe("splitRowAria", () => {
  it("reads subject, score and flags the weakest row", () => {
    const pm = normalizeMockPostmortem({ score: 14, max: 24, minutes: 45, weakest_subject: "chemistry", drill_next: "", per_subject: { physics: { score: 8, max: 8 }, chemistry: { score: 6, max: 16 } } })
    const rows = postmortemSplitRows(pm)
    expect(splitRowAria(rows[0])).toBe("physics: 8 of 8, 100 percent")
    expect(splitRowAria(rows[1])).toBe("chemistry: 6 of 16, 38 percent, weakest subject")
  })
})

// Card 58 (2230-fire live-verify wart): the postmortem had TWO stacked
// weakest-drill CTAs (a <p>-wrapped one plus the drc-actions one). Guard:
// exactly one drill CTA, and it is the drc-actions one with the busy guard.
describe("drill CTA dedupe", () => {
  const src = readFileSync(join(SRC, "SarvamMockTest.tsx"), "utf8")

  it("renders exactly one weakest-subject drill CTA", () => {
    expect((src.match(/aria-label="Drill /g) ?? []).length).toBe(1)
  })

  it("the surviving drill CTA is the drc-actions one with a busy guard", () => {
    expect(src).toContain("disabled={busy} className=\"chip demo\" aria-label=\"Drill ")
    expect(src).not.toContain("Drill your weakest subject")
  })
})

describe("mockSparkline (card 65)", () => {
  it("maps the last 10 valid scores to pct points, newest rightmost", () => {
    const h = normalizeMockHistory({
      tests: [
        { name: "a", score: 0, max: 10 },
        { name: "b", score: 5, max: 10 },
        { name: "c", score: 10, max: 10 },
      ],
      count: 3,
    })
    expect(h).not.toBeNull()
    expect(mockSparkline(h!.tests)).toBe("1.0,14.0 32.0,8.0 63.0,2.0")
  })
  it("needs at least two scoreable tests", () => {
    const h = normalizeMockHistory({ tests: [{ name: "a", score: 1, max: 2 }], count: 1 })
    expect(h).not.toBeNull()
    expect(mockSparkline(h!.tests)).toBeNull()
    expect(mockSparkline([{ name: null, score: null, max: null, weakest_subject: null, delta_vs_prev: null, date: null }])).toBeNull()
  })
})

describe("weaknessTopic (card 83)", () => {
  it("hands the ELI5 ask the weakest subject, or nothing", () => {
    const pm = { score: 3, max: 6, minutes: 9, weakest_subject: "Physics", drill_next: "Optics", per_subject: { Physics: { score: 3, max: 6 } } }
    expect(weaknessTopic(pm)).toBe("Physics")
    expect(weaknessTopic({ ...pm, weakest_subject: "  " })).toBeNull()
    expect(weaknessTopic({ ...pm, weakest_subject: "" })).toBeNull()
    expect(weaknessTopic(null)).toBeNull()
  })
})

describe("chronicChip (card 88: keeps-hurting badge)", () => {
  it("names the chronic weakest subject", () => {
    expect(chronicChip("chemistry")).toBe("keeps hurting: chemistry")
  })
  it("returns null when no chronic weakest is recorded", () => {
    expect(chronicChip(null)).toBeNull()
  })
  it("returns null for a blank chronic weakest", () => {
    expect(chronicChip("   ")).toBeNull()
  })
})

describe("scoreGoalText", () => {
  it("returns null without a usable goal", () => {
    expect(scoreGoalText(120, null)).toBeNull()
    expect(scoreGoalText(120, 0)).toBeNull()
    expect(scoreGoalText(120, -5)).toBeNull()
  })
  it("shows points to goal above the score", () => {
    expect(scoreGoalText(120, 180)).toBe("60 points to goal")
    expect(scoreGoalText(120, 121)).toBe("1 point to goal")
  })
  it("shows goal hit and past-goal states", () => {
    expect(scoreGoalText(180, 180)).toBe("goal hit")
    expect(scoreGoalText(185, 180)).toBe("past goal by 5")
  })
})
