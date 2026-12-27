import { useEffect, useState } from "react"
import { BarChart3, Loader2, RefreshCw } from "lucide-react"

/** Deck stats card: the spaced-repetition deck health at a glance —
 *  how many cards exist, how many are due right now, how many have
 *  graduated onto a schedule, and how often grading lands on "again".
 *  Keyless: one GET, pure store math on the backend. */
export type DeckStats = {
  total: number
  due: number
  learned: number
  fresh: number
  reviews: number
  againRate: number
  nextDue: string | null
}

export function normalizeDeckStats(data: unknown): DeckStats | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)
  const total = num(d.total)
  const due = num(d.due)
  const learned = num(d.learned)
  const fresh = num(d.fresh)
  const reviews = num(d.reviews)
  const rate = num(d.again_rate)
  if (total === null || due === null || learned === null || fresh === null || reviews === null || rate === null) return null
  const nextDue = typeof d.next_due === "string" && d.next_due ? d.next_due : null
  return { total, due, learned, fresh, reviews, againRate: rate, nextDue }
}

export function SarvamDeckStats() {
  const [stats, setStats] = useState<DeckStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/review/stats")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDeckStats(await res.json())
      if (!n) throw new Error("stats unreadable")
      setStats(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "deck stats failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="dstats">
      <div className="cheat-head">
        <BarChart3 aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Deck stats</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh deck stats" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {stats ? (
        stats.total === 0 ? (
          <p className="dstats-note">No cards yet. Build a deck below and this fills in.</p>
        ) : (
          <div className="dstats-rows">
            <div className="dstats-row"><span>{stats.total} cards in the deck</span><strong>{stats.due} due now</strong></div>
            <div className="dstats-row"><span>{stats.learned} on a schedule</span><span>{stats.fresh} not seen yet</span></div>
            <div className="dstats-row"><span>{stats.reviews} gradings so far</span><span>{stats.againRate}% landed on again</span></div>
            {stats.nextDue ? (
              <div className="dstats-row"><span>Next card returns</span><span>{stats.nextDue.slice(0, 16).replace("T", " ")}</span></div>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  )
}
