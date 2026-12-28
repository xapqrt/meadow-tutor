import { useCallback, useEffect, useState } from "react"
import { FolderOpen, RefreshCw, Search } from "lucide-react"

/** Deck browser card: a read-only list of every card in the deck with a topic
 *  filter and a question search. The answer text is never shown here, so
 *  browsing never spoils revision. Keyless: one GET. */
export type DeckRow = {
  key: string
  topic: string
  question: string
  note: string
  due: string
  interval_days: number
  reps: number
  lapses: number
}

export type DeckBrowse = {
  cards: DeckRow[]
  total: number
  showing: number
  topics: string[]
}

export function normalizeDeckBrowse(data: unknown): DeckBrowse | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && Number.isInteger(v) ? v : -1)
  if (!Array.isArray(d.cards) || !Array.isArray(d.topics)) return null
  const cards: DeckRow[] = []
  for (const raw of d.cards) {
    if (!raw || typeof raw !== "object") return null
    const r = raw as Record<string, unknown>
    const key = r.key
    const question = r.question
    const topic = r.topic
    const due = r.due
    const interval = num(r.interval_days)
    const reps = num(r.reps)
    const lapses = num(r.lapses)
    if (typeof key !== "string" || !key) return null
    if (typeof question !== "string" || !question) return null
    if (typeof topic !== "string" || !topic) return null
    if (typeof due !== "string" || !due) return null
    if (interval < 0 || reps < 0 || lapses < 0) return null
    const note = typeof r.note === "string" ? r.note : ""
    cards.push({ key, topic, question, note, due, interval_days: interval, reps, lapses })
  }
  const topics = d.topics.map(t => (typeof t === "string" ? t : "")).filter(Boolean)
  const total = num(d.total)
  const showing = num(d.showing)
  if (total < 0 || showing < 0) return null
  return { cards, total, showing, topics }
}

export function previewNote(note: string): string {
  return note.length > 80 ? note.slice(0, 80) + "\u2026" : note
}

function dayPart(due: string): string {
  return due.length >= 10 ? due.slice(0, 10) : due
}

export function SarvamDeckBrowser() {
  const [data, setData] = useState<DeckBrowse | null>(null)
  const [topic, setTopic] = useState("")
  const [needle, setNeedle] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  const refresh = useCallback(async (t: string, s: string) => {
    setBusy(true)
    setErr("")
    try {
      const params = new URLSearchParams()
      if (t) params.set("topic", t)
      if (s) params.set("q", s)
      const res = await fetch(`/api/sarvam/deckcards?${params.toString()}`)
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDeckBrowse(await res.json())
      if (!n) throw new Error("deck listing unreadable")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "deck browse failed")
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { refresh("", "") }, [refresh])

  const pick = (t: string) => { setTopic(t); refresh(t, needle) }
  const search = (e: React.FormEvent) => { e.preventDefault(); refresh(topic, needle) }

  return (
    <div className="dbrow">
      <div className="cheat-head">
        <FolderOpen aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Deck browser</span>
        <button onClick={() => refresh(topic, needle)} disabled={busy} className="chip" aria-label="Refresh deck browser" style={{ marginLeft: "auto" }}>
          {busy ? <LoaderSpin /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="dbrow-body">
          <div className="dbrow-chips">
            <button className={`chip ${topic === "" ? "chip-on" : ""}`} onClick={() => pick("")}>All</button>
            {data.topics.map(t => (
              <button key={t} className={`chip ${topic === t ? "chip-on" : ""}`} onClick={() => pick(t)}>{t}</button>
            ))}
          </div>
          <form className="dbrow-search" onSubmit={search}>
            <Search aria-hidden="true" size={13} />
            <input
              value={needle}
              onChange={e => setNeedle(e.target.value)}
              placeholder="Search questions…"
              aria-label="Search card questions"
            />
          </form>
          {data.cards.length === 0 ? (
            <p className="dbrow-note">No cards match.</p>
          ) : (
            <div className="dbrow-rows">
              {data.cards.map(row => (
                <div className="dbrow-line" key={row.key}>
                  <span className="dbrow-q">{row.question}</span>
                  <span className="dbrow-meta">{row.topic} · due {dayPart(row.due)} · {row.interval_days}d · {row.reps} reps{row.lapses > 0 ? ` · ${row.lapses} lapses` : ""}</span>
                  {row.note ? <span className="dbrow-src">{previewNote(row.note)}</span> : null}
                </div>
              ))}
            </div>
          )}
          <p className="dbrow-note">{data.showing === data.total ? `${data.total} cards` : `${data.showing} of ${data.total} cards`}</p>
        </div>
      ) : null}
    </div>
  )
}

function LoaderSpin() {
  return <span className="spin" aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%" }} />
}
