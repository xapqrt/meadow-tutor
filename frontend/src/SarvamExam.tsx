import { useEffect, useRef, useState } from "react"
import { Timer, Loader2 } from "lucide-react"

/** Exam card: build a mock exam from a topic, run it against the clock, see the marking.
 *  Keyless (mock provider); the same flow grades live once the Sarvam key lands. */
export type ExamQuestion = { id: string; question: string; options: string[] }
export type ExamResult = { score: number; of: number; detail: { id: string; right: boolean }[] }

/** Adapter: keep only answerable mcqs; the bank also carries short answers the exam route
 *  cannot mark, and junk rows the provider may emit. Mock and live flow through this. */
export function normalizeExamBank(data: unknown): ExamQuestion[] {
  if (!data || typeof data !== "object") return []
  const qs = (data as Record<string, unknown>).questions
  if (!Array.isArray(qs)) return []
  const out: ExamQuestion[] = []
  for (const raw of qs) {
    if (!raw || typeof raw !== "object") continue
    const q = raw as Record<string, unknown>
    const id = typeof q.id === "string" ? q.id : ""
    const text = typeof q.question === "string" ? q.question.trim() : ""
    const options = Array.isArray(q.options)
      ? q.options.filter((o): o is string => typeof o === "string" && o.trim().length > 0)
      : []
    if (id && text && options.length >= 2) out.push({ id, question: text, options })
  }
  return out
}

export function normalizeExamResult(data: unknown): ExamResult | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.score !== "number" || typeof d.of !== "number") return null
  const detail: { id: string; right: boolean }[] = []
  if (Array.isArray(d.detail)) {
    for (const raw of d.detail) {
      if (!raw || typeof raw !== "object") continue
      const x = raw as Record<string, unknown>
      if (typeof x.id === "string" && typeof x.right === "boolean") detail.push({ id: x.id, right: x.right })
    }
  }
  return { score: d.score, of: d.of, detail }
}

const MINUTES = 10

export function SarvamExam() {
  const [topic, setTopic] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [paper, setPaper] = useState<ExamQuestion[] | null>(null)
  const [picks, setPicks] = useState<Record<string, number>>({})
  const [left, setLeft] = useState(MINUTES * 60)
  const [result, setResult] = useState<ExamResult | null>(null)
  const paperRef = useRef<ExamQuestion[] | null>(null)
  const picksRef = useRef<Record<string, number>>({})

  useEffect(() => { paperRef.current = paper }, [paper])
  useEffect(() => { picksRef.current = picks }, [picks])

  function submit() {
    const p = paperRef.current
    if (!p || p.length === 0 || result) return
    fetch("/api/sarvam/exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questions: p, answers: picksRef.current, minutes: MINUTES, name: "desk-exam" }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const n = normalizeExamResult(await r.json())
        if (!n) throw new Error("bad exam reply")
        setResult(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "exam failed"))
  }

  useEffect(() => {
    if (!paper || result) return
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [paper, result])

  useEffect(() => {
    if (paper && !result && left === 0) submit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left])

  function start() {
    const t = topic.trim()
    if (!t) return
    setBusy(true); setErr(""); setResult(null); setPaper(null); setPicks({}); setLeft(MINUTES * 60)
    fetch("/api/sarvam/question-bank", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t, n: 5 }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const qs = normalizeExamBank(await r.json())
        if (qs.length === 0) throw new Error("no mcqs in the bank")
        setPaper(qs)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "could not build the exam"))
      .finally(() => setBusy(false))
  }

  function reset() {
    setPaper(null); setResult(null); setPicks({}); setLeft(MINUTES * 60); setErr("")
  }

  const mm = String(Math.floor(left / 60)).padStart(2, "0")
  const ss = String(left % 60).padStart(2, "0")

  return (
    <div className="sexam">
      <div className="cheat-head">
        <Timer aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Exam mode</span>
      </div>
      {!paper ? (
        <>
          <div className="ladder-row">
            <input className="ladder-input" aria-label="Exam topic" placeholder="Exam on which topic?" value={topic}
              onChange={(e) => setTopic(e.target.value)} />
          </div>
          <button onClick={start} disabled={busy || !topic.trim()} className="chip action">
            {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Start exam
          </button>
        </>
      ) : result ? (
        <div className="sexam-result">
          <p className="sexam-score"><strong>{result.score} / {result.of}</strong> correct</p>
          <ul className="sexam-detail">
            {result.detail.map((d, i) => (
              <li key={i}>{d.right ? "Right" : "Missed"}: {paper.find((q) => q.id === d.id)?.question ?? d.id}</li>
            ))}
          </ul>
          <button onClick={reset} className="chip action">New exam</button>
        </div>
      ) : (
        <div className="sexam-run">
          <p className="sexam-clock">{mm}:{ss}</p>
          {paper.map((q) => (
            <div key={q.id} className="sexam-q">
              <p>{q.question}</p>
              {q.options.map((o, i) => (
                <label key={i} className={"sexam-opt" + (picks[q.id] === i ? " picked" : "")}>
                  <input type="radio" name={q.id} checked={picks[q.id] === i}
                    onChange={() => setPicks((p) => ({ ...p, [q.id]: i }))} />
                  {o}
                </label>
              ))}
            </div>
          ))}
          <button onClick={submit} className="chip action">Submit</button>
        </div>
      )}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
    </div>
  )
}
