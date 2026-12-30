import { useEffect, useState } from "react"
import { Layers, Loader2 } from "lucide-react"

/** Flashcard deck builder: one tap turns a chapter into a deck of
 *  question-answer cards; every card lands in the spaced-repetition store
 *  so the existing review schedule takes over from there. */
export type DeckCard = { question: string; answer: string; source?: string }
export type DeckData = { topic: string; cards: DeckCard[] }

export function normalizeDeck(data: unknown): DeckData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.topic !== "string" || !d.topic) return null
  if (!Array.isArray(d.cards)) return null
  const cards: DeckCard[] = []
  for (const c of d.cards) {
    if (!c || typeof c !== "object") continue
    const r = c as Record<string, unknown>
    if (typeof r.question !== "string" || !r.question) continue
    if (typeof r.answer !== "string" || !r.answer) continue
    const src = typeof r.source === "string" ? r.source.trim() : ""
    cards.push(src ? { question: r.question, answer: r.answer, source: src } : { question: r.question, answer: r.answer })
  }
  if (!cards.length) return null
  return { topic: d.topic, cards }
}


/** Card (1840 fire, queue row: flashcards desktop keyboard hints): the deck
 *  cards are native buttons (Enter/Space toggle via the browser), so the
 *  hint line names that plus the arrow keys, which move the open card.
 *  Pure. */
export function flashcardsKeyHint(count: number): string {
  if (count <= 1) return "Enter or Space flips the card."
  return "Enter or Space flips the card. Arrow keys move the open card."
}

export function SarvamFlashcards() {
  const [topic, setTopic] = useState("Optics")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [deck, setDeck] = useState<DeckData | null>(null)
  const [due, setDue] = useState<number | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => { build() }, [])
  useEffect(() => {
    if (!deck) return
    function onKey(e: KeyboardEvent) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "ArrowRight" && e.key !== "ArrowLeft") return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return
      e.preventDefault()
      const n = deck!.cards.length
      setOpen((cur) => {
        if (cur === null) return e.key === "ArrowUp" || e.key === "ArrowLeft" ? n - 1 : 0
        return e.key === "ArrowUp" || e.key === "ArrowLeft" ? (cur - 1 + n) % n : (cur + 1) % n
      })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [deck])
  function build() {
    const t = topic.trim()
    if (!t) return
    setBusy(true); setErr(""); setDeck(null); setOpen(null)
    fetch("/api/sarvam/deck-build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t, count: 10 }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const raw = (await res.json()) as Record<string, unknown>
        const n = normalizeDeck(raw)
        if (!n) throw new Error("No cards came back")
        setDeck(n)
        setDue(typeof raw.due === "number" ? raw.due : null)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "deck build failed"))
      .finally(() => setBusy(false))
  }

  return (
    <div className="fdeck">
      <div className="fdeck-head">
        <Layers aria-hidden="true" size={16} />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Flashcard deck chapter"
          placeholder="Chapter"
          className="myth-topic"
        />
        <button onClick={build} disabled={busy || !topic.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} {deck ? "Build again" : "Build deck"}
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {deck ? (
        <div className="fdeck-cards">
          <div className="myth-verdict">Deck ready: {deck.cards.length} cards on {deck.topic}{due !== null ? ` · ${due} due for review` : ""}</div>
          {deck.cards.slice(0, 3).map((c, i) => (
            <button key={i} className="fdeck-card" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              <div>{c.question}</div>
              {open === i ? <div className="fdeck-ans">{c.answer}{c.source ? <div className="muted small">{c.source}</div> : null}</div> : null}
            </button>
          ))}
          <div className="myth-why">Tap a card to flip it. Every card went into the review schedule.</div>
          <div className="myth-why muted small" role="note" aria-label={flashcardsKeyHint(deck.cards.length)}>{flashcardsKeyHint(deck.cards.length)}</div>
        </div>
      ) : null}
    </div>
  )
}
