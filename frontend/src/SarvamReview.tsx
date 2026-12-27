import { useEffect, useState } from "react"
import { RotateCcw, Loader2 } from "lucide-react"

/** Review session card: flips the due flashcards one by one and grades
 *  them into the spaced-repetition schedule, so the cards the deck builder
 *  created come back right before the exam. Keyless in mock. */
export type ReviewCard = { key: string; topic: string; question: string; answer: string }
export type ReviewDue = { count: number; cards: ReviewCard[] }
export type Rating = "again" | "hard" | "good" | "easy"

export function normalizeReviewDue(data: unknown): ReviewDue | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.cards)) return null
  const cards: ReviewCard[] = []
  for (const c of d.cards) {
    if (!c || typeof c !== "object") continue
    const r = c as Record<string, unknown>
    if (typeof r.key !== "string" || !r.key) continue
    if (typeof r.question !== "string" || !r.question) continue
    if (typeof r.answer !== "string" || !r.answer) continue
    cards.push({ key: r.key, topic: typeof r.topic === "string" ? r.topic : "", question: r.question, answer: r.answer })
  }
  return { count: cards.length, cards }
}

const RATINGS: { rating: Rating; label: string }[] = [
  { rating: "again", label: "Again" },
  { rating: "hard", label: "Hard" },
  { rating: "good", label: "Good" },
  { rating: "easy", label: "Easy" },
]

export function SarvamReview() {
  const [due, setDue] = useState<ReviewDue | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [started, setStarted] = useState(false)
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [tally, setTally] = useState<Partial<Record<Rating, number>>>({})

  useEffect(() => { refresh() }, [])

  function refresh() {
    fetch("/api/sarvam/review/due")
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const n = normalizeReviewDue(await res.json())
        if (!n) throw new Error("due list unreadable")
        setDue(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "review load failed"))
  }

  function grade(rating: Rating) {
    const cards = due?.cards || []
    const card = cards[i]
    if (!card || busy) return
    setBusy(true); setErr("")
    setTally((t) => ({ ...t, [rating]: (t[rating] || 0) + 1 }))
    fetch("/api/sarvam/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: card.key, rating }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        setFlipped(false)
        if (i + 1 < cards.length) { setI(i + 1); return }
        setStarted(false); setI(0); refresh()
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "grade failed"))
      .finally(() => setBusy(false))
  }

  const cards = due?.cards || []
  const done = Object.entries(tally).map(([r, n]) => `${n} ${r}`).join(", ")

  return (
    <div className="freview">
      <div className="freview-head">
        <RotateCcw aria-hidden="true" size={16} />
        <span className="freview-label">Review due</span>
        {due ? (
          <span className="freview-count">{due.count > 0 ? `${due.count} cards` : "all caught up"}</span>
        ) : null}
        {due && due.count > 0 && !started ? (
          <button onClick={() => { setStarted(true); setI(0); setFlipped(false); setTally({}) }} className="chip action">
            Start review
          </button>
        ) : null}
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {started && due && cards[i] ? (
        flipped ? (
          <div className="freview-card">
            <div>{cards[i].question}</div>
            <div className="freview-ans">{cards[i].answer}</div>
            <div className="freview-grades">
              {RATINGS.map((r) => (
                <button key={r.rating} onClick={() => grade(r.rating)} disabled={busy} className="chip">
                  {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : null} {r.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button className="freview-card" onClick={() => setFlipped(true)}>
            <div>{cards[i].question}</div>
            <div className="myth-why">Card {i + 1} of {cards.length} · tap to flip</div>
          </button>
        )
      ) : null}
      {due && due.count === 0 && !started ? (
        <div className="myth-why">Nothing due. Built decks resurface here on schedule.</div>
      ) : null}
      {done ? <div className="freview-tally">{done}</div> : null}
    </div>
  )
}
