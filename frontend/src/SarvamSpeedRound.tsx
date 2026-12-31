import { useEffect, useRef, useState } from "react"
import { Zap, Loader2 } from "lucide-react"

/** Speed round: 60 seconds of rapid-fire MCQs on one chapter. Correct picks
 *  build a streak; the end screen shows score, accuracy and best streak. */
export type SpeedQuestion = {
  id: string
  question: string
  options: string[]
  answer_index: number
  why?: string
}
export type SpeedData = { topic: string; questions: SpeedQuestion[] }

export function normalizeSpeed(data: unknown): SpeedData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.topic !== "string") return null
  if (!Array.isArray(d.questions)) return null
  const qs: SpeedQuestion[] = []
  for (const q of d.questions) {
    if (!q || typeof q !== "object") continue
    const r = q as Record<string, unknown>
    if (typeof r.question !== "string" || !r.question) continue
    if (!Array.isArray(r.options) || !r.options.every((o) => typeof o === "string")) continue
    if (typeof r.answer_index !== "number" || !Number.isInteger(r.answer_index)) continue
    if (r.answer_index < 0 || r.answer_index >= (r.options as string[]).length) continue
    qs.push({
      id: typeof r.id === "string" ? r.id : String(qs.length),
      question: r.question,
      options: r.options as string[],
      answer_index: r.answer_index,
      why: typeof r.why === "string" ? r.why : undefined,
    })
  }
  if (!qs.length) return null
  return { topic: d.topic, questions: qs }
}

type Phase = { kind: "idle" } | { kind: "running" } | { kind: "done" }

const ROUND_SECONDS = 60

/** 1100 fire (queue row 74): pure best-score rule so it stays testable. */
export function sessionBestNext(prev: number, cur: number): number {
  return Math.max(prev, cur)
}

export function SarvamSpeedRound() {
  const [topic, setTopic] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [round, setRound] = useState<{ topic: string; qs: SpeedQuestion[] } | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: "idle" })
  const [idx, setIdx] = useState(0)
  const [left, setLeft] = useState(ROUND_SECONDS)
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(0)
  const [streak, setStreak] = useState(0)
  const [wrong, setWrong] = useState<SpeedQuestion[]>([])
  const [flash, setFlash] = useState<"ok" | "miss" | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const seenRef = useRef(0)
  const wrongRef = useRef<SpeedQuestion[]>([])
  const scoreRef = useRef(0)
  const endMeta = useRef<{ seen: number }>({ seen: 0 })
  /** 1100 fire (queue row 74): best score across the rounds ACTUALLY played
   *  this session, updated at both round-end paths. Derived from play, never
   *  invented; persists across play-again within the component's life. */
  const sessionBestRef = useRef(0)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  function finish() {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    endMeta.current = { seen: seenRef.current }
    sessionBestRef.current = sessionBestNext(sessionBestRef.current, scoreRef.current)
    setPhase({ kind: "done" })
  }

  function start() {
    const t = topic.trim()
    if (!t) return
    setBusy(true); setErr(""); setRound(null); setPhase({ kind: "idle" })
    fetch("/api/sarvam/speed-round", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t, count: 12 }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const n = normalizeSpeed(await res.json())
        if (!n) throw new Error("No questions came back")
        setRound({ topic: n.topic, qs: n.questions })
        setIdx(0); setLeft(ROUND_SECONDS); setScore(0); setBest(0); setStreak(0)
        scoreRef.current = 0; seenRef.current = 0; wrongRef.current = []
        setWrong([]); setPhase({ kind: "running" })
        endMeta.current = { seen: 0 }
        if (timer.current) clearInterval(timer.current)
        const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; endMeta.current = { seen: seenRef.current }; sessionBestRef.current = sessionBestNext(sessionBestRef.current, scoreRef.current); setPhase({ kind: "done" }) }
        timer.current = setInterval(() => {
          setLeft((l) => {
            if (l <= 1) { stop(); return 0 }
            return l - 1
          })
        }, 1000)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "round failed"))
      .finally(() => setBusy(false))
  }

  function pick(i: number) {
    if (!round || phase.kind !== "running") return
    const q = round.qs[idx]
    if (!q) return
    seenRef.current += 1
    if (i === q.answer_index) {
      scoreRef.current += 1
      setScore(scoreRef.current)
      const st = streak + 1
      setStreak(st)
      setBest((b) => Math.max(b, st))
      setFlash("ok")
    } else {
      wrongRef.current = [...wrongRef.current, q]
      setWrong(wrongRef.current)
      setStreak(0)
      setFlash("miss")
    }
    setTimeout(() => setFlash(null), 450)
    if (idx + 1 >= round.qs.length) finish()
    else setIdx(idx + 1)
  }

  const q = round && phase.kind === "running" ? round.qs[idx] : null
  const accuracy = endMeta.current.seen ? Math.round((score / endMeta.current.seen) * 100) : 0

  return (
    <div className="sround">
      {phase.kind !== "running" ? (
        <div className="sround-head">
          <Zap aria-hidden="true" size={16} />
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label="Speed round chapter"
            placeholder="Chapter"
            className="myth-topic"
          />
          <button onClick={start} disabled={busy || !topic.trim()} className="chip action">
            {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} {phase.kind === "done" ? "Go again" : "Start 60s round"}
          </button>
        </div>
      ) : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {phase.kind === "running" && q ? (
        <div className="sround-live">
          <div className="sround-bar">
            <span className="sround-timer">{left}s</span>
            <span>Q{idx + 1}</span>
            <span>{score} right</span>
            <span>streak {streak}</span>
          </div>
          <div className="sround-q">{q.question}</div>
          <div className="sround-opts">
            {q.options.map((o, i) => (
              <button key={i} className={flash ? `myth-opt ${flash === "ok" ? "right" : "wrong"}` : "myth-opt"} onClick={() => pick(i)}>{o}</button>
            ))}
          </div>
        </div>
      ) : null}
      {phase.kind === "done" ? (
        <div className="sround-result">
          <div className="myth-verdict">{score} / {endMeta.current.seen} in 60s ({accuracy}%)</div>
          <div className="myth-why">Best streak: {best}. Session best score: {sessionBestRef.current}. {wrong.length ? `${wrong.length} to revisit; skim those before the next round.` : "Clean round: nothing left to revisit."}</div>
          {wrong.slice(0, 3).map((w, i) => (<div key={i} className="myth-fix">Missed: {w.question}</div>))}
        </div>
      ) : null}
    </div>
  )
}
