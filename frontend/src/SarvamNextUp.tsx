import { useEffect, useState } from "react"
import { CalendarClock, Loader2, RefreshCw } from "lucide-react"

/** Next up: the cards coming due soonest, overdue flagged. Keyless store math. */
export type NextUpCard = { id: string; topic: string; question: string; due: string; overdue: boolean }
export type NextUp = { cards: NextUpCard[]; total: number }

export function normalizeNextUp(data: unknown): NextUp | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  if (!Array.isArray(d.cards)) return null
  const cards: NextUpCard[] = []
  for (const x of d.cards) {
    if (!x || typeof x !== "object") return null
    const r = x as Record<string, unknown>
    if (typeof r.id !== "string" || !r.id) return null
    if (typeof r.question !== "string" || !r.question) return null
    if (typeof r.due !== "string" || !r.due) return null
    if (typeof r.overdue !== "boolean") return null
    cards.push({ id: r.id, topic: typeof r.topic === "string" ? r.topic : "", question: r.question, due: r.due, overdue: r.overdue })
  }
  return { cards, total: Math.round(d.total) }
}

export function SarvamNextUp() {
  const [n, setN] = useState<NextUp | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function load() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/nextup")
      if (!res.ok) throw new Error(res.statusText)
      const norm = normalizeNextUp(await res.json())
      if (!norm) throw new Error("nextup unreadable")
      setN(norm)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "nextup failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="nup">
      <div className="cheat-head">
        <CalendarClock aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Next up</span>
        <button onClick={load} disabled={busy} className="chip" aria-label="Reload next up" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Reload
        </button>
      </div>
      {err ? <p className="nup-err" aria-live="polite">{err}</p> : null}
      {!err && n && n.cards.length === 0 ? (
        <p className="nup-empty">Nothing queued yet. Cards show up here once they have a due date.</p>
      ) : null}
      {!err && n && n.cards.length > 0 ? (
        <ul className="nup-list">
          {n.cards.map(c => (
            <li key={c.id} className="nup-row">
              <span className="nup-q">{c.question}</span>
              <span className="nup-meta">
                {c.topic ? <span className="nup-topic">{c.topic}</span> : null}
                <span className={c.overdue ? "nup-due nup-over" : "nup-due"}>
                  {c.overdue ? "overdue " : "due "}{c.due.slice(0, 10)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {n && n.cards.length > 0 && n.total > n.cards.length ? (
        <p className="nup-more">{n.total - n.cards.length} more after these</p>
      ) : null}
    </div>
  )
}
