import { useCallback, useEffect, useState } from "react"
import { GitBranch, RefreshCw } from "lucide-react"
import { normalizeDeckPick } from "./SarvamCardHistory"

/** What-if card: pick a card, see the interval each rating would give next
 *  WITHOUT grading anything. One read-only GET per pick; answers never
 *  shown. */
export type WhatIfPreview = { interval_days: number; ease: number; relearn: boolean }

export type WhatIf = {
  key: string
  current: { interval_days: number; ease: number; reps: number }
  previews: Record<string, WhatIfPreview>
}

export function normalizeWhatIf(data: unknown): WhatIf | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.key !== "string" || !d.key) return null
  if (!d.current || typeof d.current !== "object") return null
  if (!d.previews || typeof d.previews !== "object") return null
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : -1)
  const cur = d.current as Record<string, unknown>
  const iv = num(cur.interval_days)
  const ease = num(cur.ease)
  const reps = num(cur.reps)
  if (iv < 0 || ease < 0 || reps < 0) return null
  const previews: Record<string, WhatIfPreview> = {}
  for (const [rating, raw] of Object.entries(d.previews as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object") return null
    const r = raw as Record<string, unknown>
    const niv = num(r.interval_days)
    const nease = num(r.ease)
    if (!rating || niv < 0 || nease < 0) return null
    previews[rating] = { interval_days: niv, ease: nease, relearn: r.relearn === true }
  }
  return { key: d.key, current: { interval_days: iv, ease, reps }, previews }
}


/** The verdict in days (1630 fire): each rating line names when the card
 *  would next come due, not just the raw interval. Pure. */
export function whatIfDueText(intervalDays: number, today: Date = new Date()): string {
  if (!(intervalDays > 0)) return "due today"
  if (intervalDays === 1) return "due tomorrow"
  const due = new Date(today.getTime() + intervalDays * 86400000)
  return `due in ${intervalDays} days, ${due.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
}

const RATINGS = ["again", "hard", "good", "easy"] as const

export function SarvamWhatIf() {
  const [key, setKey] = useState("")
  const [data, setData] = useState<WhatIf | null>(null)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [cards, setCards] = useState<{ key: string; label: string }[]>([])

  const loadCards = useCallback(async () => {
    try {
      const res = await fetch("/api/sarvam/deckcards")
      if (!res.ok) return
      const n = normalizeDeckPick(await res.json())
      setCards(Array.isArray(n) ? n : [])
    } catch { /* picker stays empty */ }
  }, [])

  useEffect(() => { loadCards() }, [loadCards])

  const preview = useCallback(async (k: string) => {
    if (!k) return
    setBusy(true)
    setErr("")
    try {
      const res = await fetch(`/api/sarvam/what-if?key=${encodeURIComponent(k)}`)
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeWhatIf(await res.json())
      if (!n) throw new Error("preview unreadable")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "preview failed")
    } finally {
      setBusy(false)
    }
  }, [])

  return (
    <div className="wif">
      <div className="cheat-head">
        <GitBranch aria-hidden="true" size={16} />
        <span className="cheat-sec-title">What-if preview</span>
        <button onClick={() => key && preview(key)} disabled={busy || !key} className="chip" aria-label="Refresh preview" style={{ marginLeft: "auto" }}>
          {busy ? <span className="spin" aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%" }} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      <select className="wif-select" value={key} onChange={e => { setKey(e.target.value); preview(e.target.value) }} aria-label="Pick a card to preview">
        <option value="">Pick a card…</option>
        {cards.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="wif-body">
          <p className="wif-note">now: {data.current.interval_days}d · ease {data.current.ease} · {data.current.reps} reps</p>
          {RATINGS.map(r => {
            const p = data.previews[r]
            if (!p) return null
            return (
              <div className="wif-line" key={r}>
                <span className="wif-rating">{r}</span>
                <span className="wif-iv">{p.interval_days === 0 ? "today again" : `${p.interval_days}d`}</span>
                {p.interval_days > 0 && <span className="wif-due">{whatIfDueText(p.interval_days)}</span>}
                <span className="wif-meta">ease {p.ease}{p.relearn ? " · relearn" : ""}</span>
              </div>
            )
          })}
          <p className="wif-note">preview only, nothing was graded</p>
        </div>
      ) : null}
    </div>
  )
}
