/**
 * Recent topics for the 3D formula sky (last 5, localStorage-backed, keyless).
 * Pure helpers so the logic is testable without DOM.
 */
const KEY = "recentTopics3D"
export const MAX_RECENT = 5

export function readRecentTopics(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    if (!Array.isArray(raw)) return []
    return raw
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      .slice(0, MAX_RECENT)
  } catch {
    return []
  }
}

export function rememberTopic(topic: string): string[] {
  const t = topic.trim()
  if (!t) return readRecentTopics()
  const next = [
    t,
    ...readRecentTopics().filter((x) => x.toLowerCase() !== t.toLowerCase()),
  ].slice(0, MAX_RECENT)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable: in-memory only for this session */
  }
  return next
}

