import { useEffect, useState } from "react"
import { Crosshair, Eye, Loader2, RefreshCw } from "lucide-react"

/** Drill: a small practice set for the weakest topic (most lapses first).
 *  Keyless store math. */
export type DrillCard = { id: string; topic: string; question: string; answer: string }
export type Drill = { topic: string; cards: DrillCard[]; total: number; cram?: boolean }

export function normalizeDrill(data: unknown): Drill | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.topic !== "string" || typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  if (!Array.isArray(d.cards)) return null
  const cards = d.cards.flatMap((x) => {
    if (!x || typeof x !== "object") return []
    const c = x as Record<string, unknown>
    if (typeof c.id !== "string" || !c.id) return []
    if (typeof c.question !== "string" || typeof c.answer !== "string" || typeof c.topic !== "string") return []
    return [{ id: c.id, topic: c.topic, question: c.question, answer: c.answer }]
  })
  if (cards.length > d.total) return null
  return { topic: d.topic, cards, total: Math.round(d.total), cram: d.cram === true }
}

/** Card 66 (queue row 59): drill deep-link — "#drill-topic=<topic>" preselects the drill topic. */
export function drillTopicFromHash(hash: string): string | null {
  const m = /^#drill-topic=([^&]+)$/.exec(hash || "")
  if (!m) return null
  let topic = ""
  try {
    topic = decodeURIComponent(m[1])
  } catch {
    return null
  }
  topic = topic.trim()
  return topic.length > 0 && topic.length <= 120 ? topic : null
}

/** Card 78: a deep-linked topic the deck has no cards for (podium subjects like
 *  chemistry are mock subjects, not deck topics) used to land on a bare empty
 *  state. The component falls back to the default weakest-topic drill and says
 *  so, keeping the reader in a real drill instead of a dead end. */
export function drillFallbackNote(topic: string, n: Drill | null): string | null {
  if (!topic || !n || n.cards.length > 0) return null
  return `No "${topic}" cards in your deck yet. Drilling your weakest topic instead.`
}

/** Card 105 (queue row): the drill header names the mode it is actually
 *  running in, live - cram when the payload says cram, cram preview when the
 *  preview toggle is forced, normal otherwise - matching the cramstrip
 *  wording. Pure label decision. */
export function drillModeLabel(cram: boolean | undefined, forced: boolean): string {
  if (cram) return "Cram mode"
  if (forced) return "Cram preview"
  return "Normal mode"
}

/** Card 81: the drill closes the loop it opened - once the last card of the
 *  practice set is revealed, offer the fresh mock so the reader can check the
 *  drill actually moved their weakest topic. Pure visibility decision. */
export function drillLoopReady(idx: number, total: number, open: boolean): boolean {
  return open && total > 0 && idx >= total - 1
}

export function drillStreakNext(current: number, got: boolean): number {
  return got ? current + 1 : 0
}

/** Card (0015 fire: restart label): the restart chip's aria-label names the
 *  deck it restarts; null-safe because the header renders before the load
 *  lands. Pure. */
export function drillRestartLabel(topic: string | null | undefined): string {
  return topic
    ? `Restart the ${topic} drill from the first card without reloading`
    : "Restart the drill from the first card without reloading"
}

/** Card (2130 fire: got label): the got chip's aria-label names the topic
 *  being marked got, symmetric with the miss chip. Pure. */
export function drillGotLabel(topic: string): string {
  return `Got it: ${topic}, mark correct, next card`
}

/** Card (2015 fire: miss label): the miss chip's aria-label names the topic
 *  being marked missed, so a screen-reader or voice user knows which card
 *  failed and not just that one did. Pure. */
export function drillMissLabel(topic: string): string {
  return `Missed it: ${topic}, reset streak, next card`
}

/** Card (1900 fire: streak record): the best-ever run in this deck, persisted
 *  in localStorage so it survives reloads; drillRecordNext is the pure max the
 *  got-button applies. Load misses or storage errors stay silent. Pure. */
export function drillRecordNext(record: number, streak: number): number {
  return Math.max(record, streak)
}

const DRILL_RECORD_KEY = "mt-drill-record"

export function drillRecordLoad(): number {
  try {
    const v = Number(window.localStorage.getItem(DRILL_RECORD_KEY))
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
  } catch {
    return 0
  }
}

export function drillRecordSave(record: number): void {
  try {
    window.localStorage.setItem(DRILL_RECORD_KEY, String(record))
  } catch {
    /* storage unavailable: the record stays session-only */
  }
}

/** Card (0300 fire: streak tip): a title tooltip explaining what the streak
 *  count means to a first-time judge. Pure. */
export function drillStreakTip(record: number): string {
  return "Correct answers in a row this drill; a miss resets the count." +
    (record > 1 ? " Record: best run ever, saved on this device." : "")
}

/** Card 133: streak milestone - at 5 and 10 in a row the drill celebrates
 *  with a small accent chip beside the streak line. Pure label decision. */
export function drillStreakMilestone(streak: number): string | null {
  if (streak === 5) return "5 in a row \u00b7 strong run"
  if (streak === 10) return "10 in a row \u00b7 locked in"
  return null
}

/** Card 88: keyboard grading - once the answer is revealed, G grades Got it
 *  and M grades Missed (the same drillStreakNext handlers as the buttons).
 *  Pure decision; a reader typing in any input never grades by accident. */
export function drillKeyAction(
  key: string,
  open: boolean,
  tagName: string | null,
  isContentEditable: boolean
): "got" | "missed" | null {
  if (!open) return null
  const tag = (tagName || "").toUpperCase()
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || isContentEditable) return null
  if (key === "g" || key === "G") return "got"
  if (key === "m" || key === "M") return "missed"
  return null
}

/** Card 90: after a Missed grade the drill hands the reader to the postmortem:
 *  the answer-diff block when one is rendered, else the mock-test card that
 *  builds one. Pure target decision. */
export function drillMissJumpSelector(hasDiff: boolean): string {
  return hasDiff ? ".mock-diff" : '[data-shot="mock-test"]'
}

/** Card 90: the miss-jump chip state - a Missed grade arms it, a Got grade or
 *  a fresh drill clears it. Pure transition. */
export function drillMissFlagNext(got: boolean): boolean {
  return !got
}

/** Card (1545 fire): the drill tracks the cards a reader actually flunked
 *  in this session, so the end-of-pass recap can name them with their topic.
 *  drillRevisitsNext: a Missed adds the card, a later Got removes it (it was
 *  re-learned), one entry per card id. Pure transition. */
export type DrillRevisit = { id: string; topic: string }
export function drillRevisitsNext(prev: DrillRevisit[], card: DrillCard | null | undefined, got: boolean): DrillRevisit[] {
  if (!card || !card.id) return prev
  const rest = prev.filter((r) => r.id !== card.id)
  return got ? rest : [...rest, { id: card.id, topic: card.topic }]
}

/** Card (1545 fire): the end-of-pass line names the cards to revisit with
 *  their topic, tallied first-seen (Optics (2), Kinematics (1)). Nothing
 *  flunked -> null: no invented recap. Pure. */
export function drillRevisitLine(missed: DrillRevisit[]): string | null {
  if (!Array.isArray(missed) || missed.length === 0) return null
  const order: string[] = []
  const counts = new Map<string, number>()
  for (const m of missed) {
    const t = (m.topic || "unsorted").trim() || "unsorted"
    if (!counts.has(t)) order.push(t)
    counts.set(t, (counts.get(t) || 0) + 1)
  }
  return "Revisit after this pass: " + order.map((t) => t + " (" + counts.get(t) + ")").join(", ")
}

/** Card 142: topic chips for the drill card - the topics a judge can pick to
 *  drill, read off the heatmap keys (every topic holding cards). Pure: sorted,
 *  blank or oversized names dropped, capped at 8 so the row stays compact. */
export function drillTopicChips(heat: unknown): string[] {
  if (!heat || typeof heat !== "object") return []
  return Object.keys(heat as Record<string, unknown>)
    .filter((t) => typeof t === "string" && t.trim().length > 0 && t.length <= 120)
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 8)
}

export function SarvamDrill() {
  const [d, setD] = useState<Drill | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [idx, setIdx] = useState(0)
  const [open, setOpen] = useState(false)
  const [forced, setForced] = useState(false)
  const [fallback, setFallback] = useState<string | null>(null)
  const [streak, setStreak] = useState(0)
  const [record, setRecord] = useState(() => drillRecordLoad())
  const [missed, setMissed] = useState(false)
  const [revisits, setRevisits] = useState<DrillRevisit[]>([])
  const [topics, setTopics] = useState<string[]>([])

  async function load(topic?: string | null) {
    setBusy(true); setErr("")
    try {
      const res = await fetch(topic ? "/api/sarvam/drill?topic=" + encodeURIComponent(topic) : "/api/sarvam/drill")
      if (!res.ok) throw new Error(res.statusText)
      let n = normalizeDrill(await res.json())
      if (!n) throw new Error("drill unreadable")
      const note = drillFallbackNote(topic || "", n)
      if (note) {
        // Card 78: the named topic has no cards (e.g. a mock-subject deep-link);
        // fall back to the default weakest-topic drill instead of a dead end.
        setFallback(note)
        const res2 = await fetch("/api/sarvam/drill")
        if (!res2.ok) throw new Error(res2.statusText)
        const n2 = normalizeDrill(await res2.json())
        if (!n2) throw new Error("drill unreadable")
        n = n2
      } else {
        setFallback(null)
      }
      setD(n); setIdx(0); setOpen(false); setMissed(false); setRevisits([])
    } catch (e) {
      setErr(e instanceof Error ? e.message : "drill failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    let alive = true
    fetch("/api/sarvam/heatmap")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setTopics(drillTopicChips(j)) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const t = drillTopicFromHash(window.location.hash)
    if (t) {
      load(t)
      history.replaceState(null, "", window.location.pathname + window.location.search)
    } else {
      load()
    }
  }, [])
  /** Card 76 (queue row: podium row deep-link): the writer (drillHashFor, card 71) sets the
   *  hash from the mock postmortem podium; this listener is the reader for in-page clicks,
   *  so a podium row click drills that topic without a page reload. */
  useEffect(() => {
    const onHash = () => {
      const t = drillTopicFromHash(window.location.hash)
      if (!t) return
      load(t)
      history.replaceState(null, "", window.location.pathname + window.location.search)
      document.querySelector(".drc")?.scrollIntoView({ block: "start" })
    }
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  /** Card 88: keyboard listener - G/M grade the revealed card and advance, so
   *  a reader can run the whole drill from the keyboard. Only live while an
   *  answer is open, and never while the target is an editable field. */
  useEffect(() => {
    if (!open || !d || d.cards.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const act = drillKeyAction(e.key, open, t ? t.tagName : null, t ? t.isContentEditable : false)
      if (!act) return
      e.preventDefault()
      setStreak((prev) => drillStreakNext(prev, act === "got"))
      setMissed(act === "missed")
      setRevisits((prev) => drillRevisitsNext(prev, cur, act === "got"))
      setIdx((prev) => (prev + 1) % d.cards.length)
      setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, d])

  const cur = d && d.cards.length > 0 ? d.cards[Math.min(idx, d.cards.length - 1)] : null
  const milestone = streak > 0 ? drillStreakMilestone(streak) : null

  return (
    <div className="drc" data-shot="drill">
      <div className="cheat-head">
        <Crosshair aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Drill</span>
        <span className="chip drc-mode" role="status" aria-label="The mode this drill is running in">{drillModeLabel(d?.cram, forced)}</span>
        <button onClick={() => setForced(!forced)} className="chip" aria-pressed={forced} aria-label="Toggle cram mode preview">{forced ? "Cram preview: on" : "Try cram mode"}</button>
        <button onClick={() => { setIdx(0); setOpen(false); setMissed(false) }} disabled={busy} className="chip" aria-label={drillRestartLabel(d?.topic)} title="Back to card 1, same drill, no refetch">Restart drill</button>
        <span className="muted small" style={{ alignSelf: "center" }}>same cards, no refetch</span>
        <button onClick={() => load()} disabled={busy} className="chip" aria-label="Reload drill" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Reload
        </button>
      </div>
      {topics.length > 0 ? (
        <div className="drc-topics" role="group" aria-label="Pick a topic to drill">
          {topics.map((t) => (
            <button
              key={t}
              onClick={() => load(t)}
              disabled={busy}
              className={"chip" + (d && d.topic === t ? " drc-topic-on" : "")}
              aria-pressed={Boolean(d && d.topic === t)}
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {fallback ? <p className="muted small drill-fallback" aria-live="polite">{fallback}</p> : null}
      {d && (d.cram || forced) && d.cards.length > 0 ? (
        <div className="cramstrip">{d.cram ? "Cram mode: overdue cards first (exam inside 7 days)" : "Cram mode preview: overdue cards first (exam inside 7 days)"}</div>
      ) : null}
      {d ? (
        d.cards.length === 0 ? (
          <p className="muted small">{d.topic ? `No cards in ${d.topic} yet.` : "Add cards and the weakest topic drills itself."}</p>
        ) : (
          <div className="drc-body">
            <p className="muted small">Weakest topic: {cur?.topic} ({idx + 1} of {d.cards.length})</p>
            {streak > 0 ? <p className="drc-streak" aria-live="polite" title={drillStreakTip(record)}>{streak} in a row{record > 1 ? <span className="drc-record"> · record {record}</span> : ""}</p> : null}
            {milestone ? (
              <span className="chip drc-milestone" role="status">{milestone}</span>
            ) : null}
            <p className="drc-q">{cur?.question}</p>
            {open ? <p className="drc-a">{cur?.answer}</p> : null}
            <div className="drc-actions">
              {!open ? (
                <button onClick={() => setOpen(true)} className="chip" aria-label="Reveal answer">
                  <Eye aria-hidden="true" size={12} /> Reveal
                </button>
              ) : (
                <>
                  <button onClick={() => { setStreak(drillStreakNext(streak, true)); setRecord((r) => { const nr = drillRecordNext(r, streak + 1); drillRecordSave(nr); return nr }); setRevisits((prev) => drillRevisitsNext(prev, cur, true)); setIdx((idx + 1) % d.cards.length); setOpen(false); setMissed(false) }} className="chip drc-got" aria-label={cur ? drillGotLabel(cur.topic) : "Got it: mark correct, next card"}>
                    Got it
                  </button>
                  <button onClick={() => { setStreak(drillStreakNext(streak, false)); setRevisits((prev) => drillRevisitsNext(prev, cur, false)); setIdx((idx + 1) % d.cards.length); setOpen(false); setMissed(true) }} className="chip drc-miss" aria-label={cur ? drillMissLabel(cur.topic) : "Missed it: reset streak, next card"}>
                    Missed
                  </button>
                  <span className="muted small drc-keyhint" aria-hidden="true">G = got, M = missed</span>
                </>
              )}
            </div>
            {missed ? (
              <button
                onClick={() => {
                  const hasDiff = !!document.querySelector(".mock-diff")
                  document.querySelector(drillMissJumpSelector(hasDiff))?.scrollIntoView({ block: "start" })
                }}
                className="chip drill-miss-jump"
                aria-label="Missed one? Jump to the answer diff in the mock test"
              >
                Missed one? Check the answer diff
              </button>
            ) : null}
            {(() => { const rl = drillRevisitLine(revisits); return drillLoopReady(idx, d.cards.length, open) && rl ? <p className="muted small drc-revisit">{rl}</p> : null })()}
            {drillLoopReady(idx, d.cards.length, open) ? (
              <button
                onClick={() => document.querySelector('[data-shot="mock-test"]')?.scrollIntoView({ block: "start" })}
                className="chip drill-loop-cta"
                aria-label="Drilled it? Take a fresh mock"
              >
                Drilled it? Take a fresh mock
              </button>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  )
}
