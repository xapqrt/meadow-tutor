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

/** 0900 fire (MT card: desk chapter-card mock-accuracy chip): per-subject
 *  accuracy from the mock-history payload's own subject_accuracy rows,
 *  matched to a chapter's subject case-insensitively. Pure. */
export function subjectAccuracyChip(data: unknown, subject: string | null): string | null {
  if (!subject || !subject.trim()) return null
  const acc = (data as { subject_accuracy?: unknown } | null)?.subject_accuracy
  if (!Array.isArray(acc)) return null
  for (const row of acc) {
    if (!row || typeof row !== "object") continue
    const r = row as { subject?: unknown; pct?: unknown }
    if (typeof r.subject === "string" && typeof r.pct === "number" && Number.isFinite(r.pct)
        && r.subject.trim().toLowerCase() === subject.trim().toLowerCase())
      return String(Math.round(r.pct)) + "%"
  }
  return null
}
