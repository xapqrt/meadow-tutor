export type MockTrend = "up" | "down" | "flat"

/** Card (queue row: mock trend chip on the Today greeting): the history
 *  endpoint's own trend verdict (last score vs first) as a small arrow chip,
 *  so a judge reads the mock lane's direction at a glance. Pure. */
export function normalizeMockTrend(data: unknown): MockTrend | null {
  if (!data || typeof data !== "object") return null
  const t = (data as { trend?: unknown }).trend
  return t === "up" || t === "down" || t === "flat" ? t : null
}

export function mockTrendText(t: MockTrend | null): string | null {
  if (t === "up") return "\u25b2 trend up"
  if (t === "down") return "\u25bc trend down"
  return null
}
