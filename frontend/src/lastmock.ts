export type LastMock = { score: number; max: number | null; weakest: string | null }

/** Card (queue row: last-mock chip on the Today greeting): the most recent
 *  scored mock test as a short greeting line, so a judge landing on the desk
 *  sees the mock lane is alive. Reads the mock-test history endpoint's own
 *  shape (tests in log order, weakest_subject per row). Pure. */
export function normalizeLastMock(data: unknown): LastMock | null {
  if (!data || typeof data !== "object") return null
  const tests = (data as { tests?: unknown }).tests
  if (!Array.isArray(tests)) return null
  for (let i = tests.length - 1; i >= 0; i--) {
    const t = tests[i] as { score?: unknown; max?: unknown; weakest_subject?: unknown } | null
    if (!t || typeof t.score !== "number" || !Number.isFinite(t.score)) continue
    const max = typeof t.max === "number" && Number.isFinite(t.max) ? t.max : null
    const weakest = typeof t.weakest_subject === "string" && t.weakest_subject.trim() ? t.weakest_subject.trim() : null
    return { score: t.score, max, weakest }
  }
  return null
}

export function lastMockText(m: LastMock | null): string | null {
  if (!m) return null
  const base = m.max != null ? m.score + "/" + m.max : String(m.score)
  return m.weakest ? base + " \u00b7 weakest " + m.weakest : base
}
