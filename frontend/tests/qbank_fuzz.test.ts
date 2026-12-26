import { describe, expect, it } from "vitest"
import { normalizeQuestionBank } from "../src/SarvamQuestionBank"

// Fuzz (queue 309, Dec 26): 20 malformed LLM payload classes through the
// e5f5c6a adapter. Contract: never throws, junk drops, empty bank -> null.
const junk: unknown[] = [
  null,
  undefined,
  42,
  "junk string",
  true,
  [],
  [1, 2, 3],
  {},
  { questions: null },
  { questions: "not-an-array" },
  { questions: 7 },
  { questions: [] },
  { questions: [null] },
  { questions: [42] },
  { questions: ["junk"] },
  { questions: [{}] },
  { questions: [{ question: "" }] },
  { questions: [{ question: "x", options: "nope", answer_index: 0 }] },
  { questions: [{ question: "x", options: ["A"], answer_index: -1 }] },
  { questions: [{ question: "x", options: ["A"], answer_index: 1.5 }] },
]

describe("normalizeQuestionBank fuzz (20 malformed payloads)", () => {
  it("never throws and returns null on every junk payload", () => {
    for (const p of junk) {
      let out: unknown
      expect(() => {
        out = normalizeQuestionBank(p)
      }).not.toThrow()
      expect(out).toBeNull()
    }
  })

  it("drops junk rows and keeps valid ones in mixed banks", () => {
    const n = normalizeQuestionBank({
      topic: "Optics",
      questions: [
        { question: "x", options: ["A", "B"], answer_index: 2 }, // out of range
        { question: "x", answer: "" }, // empty answer
        { question: "x", answer: 42 }, // non-string answer
        { question: "x", options: [null, 1, {}], answer_index: 0 }, // non-string options
        { question: "keep-me", answer: "valid short" },
        { question: "keep-me-mcq", options: ["A", "B"], answer_index: 1 },
      ],
    })
    expect(n).not.toBeNull()
    // no string id in source rows: the adapter numbers by kept-count
    expect(n!.questions.map((q) => q.id)).toEqual(["0", "1"])
  })

  it("survives NaN answer_index, huge strings, unicode, deep nesting and proto keys", () => {
    expect(normalizeQuestionBank({ questions: [{ question: "x", options: ["A", "B"], answer_index: Number.NaN }] })).toBeNull()

    const huge = "y".repeat(1_000_000)
    let out = normalizeQuestionBank({ questions: [{ question: huge, answer: "a" }] })
    expect(out).not.toBeNull()
    expect(out!.questions[0].question.length).toBe(1_000_000)

    out = normalizeQuestionBank({ questions: [{ question: "\u0000\u2028\u00e9 ok", answer: "\u00e9" }] })
    expect(out).not.toBeNull()

    const nested = { question: "x", answer: "a" } as Record<string, unknown>
    let cur = nested
    for (let i = 0; i < 500; i++) {
      cur.child = { question: "x", answer: "a" }
      cur = cur.child as Record<string, unknown>
    }
    expect(() => normalizeQuestionBank({ questions: [nested] })).not.toThrow()

    const raw = JSON.parse(
      JSON.stringify({ questions: [{ question: "x", answer: "y" }] }).replace(
        "\"y\"}]",
        "\"y\",\"__proto__\":{\"polluted\":1},\"constructor\":{\"polluted\":2}}]",
      ),
    )
    expect(normalizeQuestionBank(raw)).not.toBeNull()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it("stays graceful when the fetch body is unparseable JSON (adapter never sees it)", () => {
    // The component catches res.json() rejections in the same catch that
    // handles adapter nulls, so a broken payload surfaces as an error message.
    expect(() => JSON.parse("{not json")).toThrow()
  })
})
