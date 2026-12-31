import { useEffect, useRef, useState } from "react"
import { Heart, Loader2, RefreshCw, Swords, Trophy } from "lucide-react"
import { normalizeQMix, type QMixQ } from "./SarvamQuizMix"

/** Boss battle: the daily quiz mix as a timed run. Three lives, combo
 *  multiplier, 20s per question. Read-only, no SRS writes. */
export type BossState = { score: number; combo: number; lives: number }

export function bossMult(combo: number): number {
  return Math.min(3, 1 + 0.25 * combo)
}

export function onCorrect(s: BossState): BossState {
  return { score: s.score + Math.round(100 * bossMult(s.combo)), combo: s.combo + 1, lives: s.lives }
}

export function onWrong(s: BossState): BossState {
  return { score: s.score, combo: 0, lives: Math.max(0, s.lives - 1) }
}

/** 1215 fire (queue row 81): the weakest topic from the answers actually
 *  given this round - the most-missed topic, ties broken by the latest miss,
 *  null when nothing was missed. Derived, never invented. Pure. */
export function weakestTopic(missed: string[]): { topic: string; misses: number } | null {
  if (!missed.length) return null
  const counts = new Map<string, { n: number; last: number }>()
  missed.forEach((t, i) => {
    const cur = counts.get(t)
    counts.set(t, { n: (cur?.n ?? 0) + 1, last: i })
  })
  let best: { topic: string; misses: number; last: number } | null = null
  for (const [topic, c] of counts) {
    if (!best || c.n > best.misses || (c.n === best.misses && c.last > best.last)) {
      best = { topic, misses: c.n, last: c.last }
    }
  }
  return best ? { topic: best.topic, misses: best.misses } : null
}

const BOSS_STOP = new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "for", "and", "or", "with", "by", "as", "at", "it", "its", "that", "this", "s", "over", "into", "be", "was", "were", "from", "which", "what", "how", "why"])

export function shortHit(expected: string, said: string): boolean {
  const toks = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(" ").filter((x) => x && !BOSS_STOP.has(x))
  const e = toks(expected)
  const s = new Set(toks(said))
  if (e.length === 0) return said.trim().length > 0
  const hit = e.filter((t) => s.has(t)).length / e.length
  return hit >= 0.6
}

const SECONDS = 20

export function SarvamBossBattle() {
  const [qs, setQs] = useState<QMixQ[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [idx, setIdx] = useState(0)
  const [st, setSt] = useState<BossState>({ score: 0, combo: 0, lives: 3 })
  const [over, setOver] = useState(false)
  const [left, setLeft] = useState(SECONDS)
  const [typed, setTyped] = useState("")
  const [picked, setPicked] = useState<string | null>(null)
  const [fb, setFb] = useState<{ correct: boolean; gained: number } | null>(null)
  const missedRef = useRef<string[]>([])
  const stRef = useRef(st)
  stRef.current = st
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  async function load() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/quiz-mix?n=10")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeQMix(await res.json())
      if (!n || n.questions.length === 0) throw new Error("no questions")
      setQs(n.questions); setIdx(0); setSt({ score: 0, combo: 0, lives: 3 })
      setOver(false); setLeft(SECONDS); setTyped(""); setPicked(null); setFb(null)
      missedRef.current = []
    } catch (e) {
      setErr(e instanceof Error ? e.message : "boss load failed")
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { load() }, [])

  const q = qs && !over ? qs[Math.min(idx, qs.length - 1)] : null

  useEffect(() => {
    if (!q || over) return
    setLeft(SECONDS)
    timerRef.current = setInterval(() => {
      setLeft((l) => {
        if (l <= 1) { clearInterval(timerRef.current!); settle(false); return 0 }
        return l - 1
      })
    }, 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [idx, q?.question])

  function settle(correct: boolean) {
    if (timerRef.current) clearInterval(timerRef.current)
    if (!correct && q?.topic) missedRef.current.push(q.topic)
    const cur = stRef.current
    setFb({ correct, gained: correct ? Math.round(100 * bossMult(cur.combo)) : 0 })
    setSt((s) => {
      const ns = correct ? onCorrect(s) : onWrong(s)
      if (ns.lives <= 0 || !qs || idx + 1 >= qs.length) setOver(true)
      else setIdx(idx + 1)
      return ns
    })
    setPicked(null); setTyped("")
  }

  if (over && qs) {
    const asked = Math.min(idx + 1, qs.length)
    return (
      <div className="sarl-card boss-card">
        <div className="cheat-head"><Trophy aria-hidden="true" size={16} /><span className="cheat-sec-title">Boss battle</span></div>
        <p className="boss-big">{st.score}</p>
        {(() => { const wt = weakestTopic(missedRef.current); return wt ? <p className="muted small boss-weakest" aria-live="polite">Weakest topic: {wt.topic} ({wt.misses} miss{wt.misses === 1 ? "" : "es"}).</p> : null })()}
        <p className="muted small">{asked} questions · {st.combo > 0 ? `combo ${st.combo}` : "no combo"} · {st.lives} lives left</p>
        <button onClick={load} disabled={busy} className="chip boss-retry">{busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Run it again</button>
      </div>
    )
  }

  return (
    <div className="sarl-card boss-card">
      <div className="cheat-head">
        <Swords aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Boss battle</span>
        <span className="boss-stats" style={{ marginLeft: "auto" }}>
          {Array.from({ length: 3 }, (_, i) => (
            <Heart key={i} aria-hidden="true" size={13} color={i < st.lives ? "#8b2f27" : "rgba(127,127,127,0.35)"} fill={i < st.lives ? "#8b2f27" : "none"} />
          ))}
          <span className="boss-score">{st.score}</span>
        </span>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {!q ? (
        <p className="muted small">{busy ? "Loading boss…" : "No questions yet."}</p>
      ) : (
        <>
          <div className="boss-bar" aria-hidden="true"><span style={{ width: `${(left / SECONDS) * 100}%` }} /></div>
          <p className="muted small">Q {idx + 1}/{qs?.length} · combo x{bossMult(st.combo).toFixed(2)} · {left}s</p>
          <p className="boss-q"><b>{q.question}</b></p>
          {q.topic ? <p className="muted small boss-topic">{q.topic}</p> : null}
          {q.options && q.options.length > 0 ? (
            <div className="boss-opts">
              {q.options.map((o) => (
                <button key={o} onClick={() => { setPicked(o); settle(o === q.options![q.answer_index ?? -1]) }}
                  disabled={picked !== null} className="chip boss-opt">{o}</button>
              ))}
            </div>
          ) : (
            <div className="boss-typed">
              <input className="boss-input" value={typed} onChange={(e) => setTyped(e.target.value)}
                placeholder="type the answer" aria-label="Your answer" disabled={picked !== null}
                onKeyDown={(e) => { if (e.key === "Enter" && typed.trim()) { setPicked(typed); settle(shortHit(q.answer ?? "", typed)) } }} />
              <button onClick={() => { setPicked(typed); settle(shortHit(q.answer ?? "", typed)) }}
                disabled={picked !== null || !typed.trim()} className="chip boss-go">Answer</button>
            </div>
          )}
          {fb ? <p className="muted small">{fb.correct ? `+${fb.gained}` : "miss"}</p> : null}
        </>
      )}
    </div>
  )
}
