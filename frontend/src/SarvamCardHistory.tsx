import { useCallback, useEffect, useState } from "react"
import { History, RefreshCw } from "lucide-react"

/** Card history card: pick a card, see every grading it has ever gotten,
 *  oldest first. The answer text is never shown, so studying it here never
 *  spoils revision. Keyless: two GETs. */
export type HistoryEntry = { at: string; rating: string }

export type CardHistory = {
  key: string
  topic: string
  question: string
  due: string
  interval_days: number
  reps: number
  lapses: number
  entries: HistoryEntry[]
  total: number
}

export function normalizeCardHistory(data: unknown): CardHistory | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && Number.isInteger(v) ? v : -1)
  const str = (v: unknown) => (typeof v === "string" && v ? v : null)
  const key = str(d.key)
  const topic = str(d.topic)
  const question = str(d.question)
  const due = str(d.due)
  if (!key || !topic || !question || !due) return null
  const interval = num(d.interval_days)
  const reps = num(d.reps)
  const lapses = num(d.lapses)
  const total = num(d.total)
  if (interval < 0 || reps < 0 || lapses < 0 || total < 0) return null
  if (!Array.isArray(d.entries)) return null
  const entries: HistoryEntry[] = []
  for (const raw of d.entries) {
    if (!raw || typeof raw !== "object") return null
    const e = raw as Record<string, unknown>
    const at = str(e.at)
    const rating = str(e.rating)
    if (!at || !rating) return null
    entries.push({ at, rating })
  }
  return { key, topic, question, due, interval_days: interval, reps, lapses, entries, total }
}

export function normalizeDeckPick(data: unknown): { key: string; label: string }[] {
  if (!data || typeof data !== "object") return []
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.cards)) return []
  const out: { key: string; label: string }[] = []
  for (const raw of d.cards) {
    if (!raw || typeof raw !== "object") continue
    const r = raw as Record<string, unknown>
    if (typeof r.key === "string" && r.key && typeof r.question === "string" && r.question) {
      out.push({ key: r.key, label: r.question })
    }
  }
  return out
}

function stamp(at: string): string {
  return at.length >= 16 ? at.slice(0, 16).replace("T", " ") : at
}

export function SarvamCardHistory() {
  const [picks, setPicks] = useState<{ key: string; label: string }[]>([])
  const [picked, setPicked] = useState("")
  const [data, setData] = useState<CardHistory | null>(null)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async (key: string) => {
    if (!key) { setData(null); return }
    setBusy(true)
    setErr("")
    try {
      const res = await fetch(`/api/sarvam/card-history?key=${encodeURIComponent(key)}`)
      if (!res.ok) throw new Error(res.status === 404 ? "card not found" : res.statusText)
      const n = normalizeCardHistory(await res.json())
      if (!n) throw new Error("history unreadable")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "history failed")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    fetch("/api/sarvam/deckcards")
      .then(r => (r.ok ? r.json() : null))
      .then(j => setPicks(normalizeDeckPick(j)))
      .catch(() => setPicks([]))
  }, [])

  return (
    <div className="chist">
      <div className="cheat-head">
        <History aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Card history</span>
        <button onClick={() => refresh(picked)} disabled={busy || !picked} className="chip" aria-label="Refresh card history" style={{ marginLeft: "auto" }}>
          {busy ? <span className="spin" aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%" }} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      <div className="chist-picker">
        <select
          value={picked}
          onChange={e => { setPicked(e.target.value); refresh(e.target.value) }}
          aria-label="Pick a card"
        >
          <option value="">Pick a card…</option>
          {picks.map(p => (
            <option key={p.key} value={p.key}>{p.label}</option>
          ))}
        </select>
      </div>
      {data ? (
        <div className="chist-body">
          <p className="chist-q">{data.question}</p>
          <p className="chist-meta">{data.topic} · due {data.due.slice(0, 10)} · {data.interval_days}d · {data.reps} reps · {data.lapses} lapses</p>
          {data.entries.length === 0 ? (
            <p className="chist-note">No gradings yet.</p>
          ) : (
            <div className="chist-rows">
              {data.entries.map((e, i) => (
                <div className="chist-line" key={`${e.at}-${i}`}>
                  <span className="chist-at">{stamp(e.at)}</span>
                  <span className="chist-rating">{e.rating}</span>
                </div>
              ))}
            </div>
          )}
          <p className="chist-note">{data.total === data.entries.length ? `${data.total} gradings` : `newest ${data.entries.length} of ${data.total} gradings`}</p>
        </div>
      ) : null}
    </div>
  )
}
