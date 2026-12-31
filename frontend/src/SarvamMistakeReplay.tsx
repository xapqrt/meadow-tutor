import { useEffect, useState } from "react"
import { Loader2, RefreshCw, RotateCcw } from "lucide-react"

/** Mistake replay: the SRS cards you actually flunked, newest lapse first,
 *  question up front, answer behind a reveal. Keyless. */
export type MRCard = { key: string; topic: string; question: string; answer: string; lapsed_at: string | null; lapses: number; reviews: number }
export type MR = { cards: MRCard[]; total: number; last_lapse: string | null }

export function normalizeMistakeReplay(data: unknown): MR | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  if (!Array.isArray(d.cards)) return null
  if (d.cards.length > Math.round(d.total)) return null
  const cards: MRCard[] = []
  for (const x of d.cards) {
    if (!x || typeof x !== "object") return null
    const r = x as Record<string, unknown>
    if (typeof r.question !== "string" || !r.question) return null
    if (typeof r.answer !== "string") return null
    if (typeof r.lapses !== "number" || r.lapses < 1) return null
    cards.push({
      key: typeof r.key === "string" ? r.key : "",
      topic: typeof r.topic === "string" ? r.topic : "Untagged",
      question: r.question,
      answer: r.answer,
      lapsed_at: typeof r.lapsed_at === "string" ? r.lapsed_at : null,
      lapses: Math.round(r.lapses),
      reviews: typeof r.reviews === "number" ? Math.round(r.reviews) : 0,
    })
  }
  return { cards, total: Math.round(d.total), last_lapse: typeof d.last_lapse === "string" ? d.last_lapse : null }
}

/** Card (1300 fire): the header names the total missed from the payload only;
 *  bare when nothing is loaded or no cards are shown. Pure, mirrors deckHeaderSuffix. */
export function mistakeReplayHeaderSuffix(total: number | null | undefined): string | null {
  return typeof total === "number" && Number.isFinite(total) && total > 0 ? ` · ${total} missed` : null
}

function day(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  return isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export function SarvamMistakeReplay() {
  const [m, setM] = useState<MR | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [open, setOpen] = useState<Record<number, boolean>>({})

  async function load() {
    setBusy(true); setErr(""); setOpen({})
    try {
      const res = await fetch("/api/sarvam/mistake-replay")
      if (!res.ok) throw new Error(res.statusText)
      const norm = normalizeMistakeReplay(await res.json())
      if (!norm) throw new Error("replay unreadable")
      setM(norm)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "replay failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="mr">
      <div className="cheat-head">
        <RotateCcw aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Mistake replay</span>
        {(() => { const suf = m && m.cards.length > 0 ? mistakeReplayHeaderSuffix(m.total) : null; return suf ? <span className="mr-count" aria-live="polite">{suf}</span> : null })()}
        <button onClick={load} disabled={busy} className="chip" aria-label="Reload mistakes" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Reload
        </button>
      </div>
      {err ? <p className="mr-err" aria-live="polite">{err}</p> : null}
      {!err && m && m.cards.length === 0 ? (
        <p className="mr-empty">No lapses yet. Cards you flunk land here for a quick replay.</p>
      ) : null}
      {!err && m && m.cards.length > 0 ? (
        <ul className="mr-list">
          {m.cards.map((c, i) => (
            <li key={c.key || i} className="mr-row">
              <span className="mr-q">{c.question}</span>
              <span className="mr-topic">{c.topic}</span>
              <span className="mr-meta">{day(c.lapsed_at)} · {c.lapses} {c.lapses === 1 ? "lap" : "laps"}</span>
              {open[i] ? <span className="mr-a">{c.answer}</span> : (
                <button onClick={() => setOpen({ ...open, [i]: true })} className="chip" aria-label="Reveal answer">Reveal</button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {m && m.cards.length > 0 ? (
        <p className="mr-sum">newest first</p>
      ) : null}
    </div>
  )
}
