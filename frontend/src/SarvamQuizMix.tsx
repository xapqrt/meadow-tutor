import { useEffect, useState } from "react"
import { ListChecks, Loader2, RefreshCw } from "lucide-react"

/** Daily quiz mix: one tap, questions weighted by topic weakness. Keyless mock provider. */
export type QMixQ = { question: string; topic: string; options?: string[]; answer?: string; answer_index?: number }
export type QMix = { questions: QMixQ[]; total: number }

export function normalizeQMix(data: unknown): QMix | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  if (!Array.isArray(d.questions)) return null
  if (d.questions.length !== Math.round(d.total)) return null
  const questions: QMixQ[] = []
  for (const x of d.questions) {
    if (!x || typeof x !== "object") return null
    const r = x as Record<string, unknown>
    if (typeof r.question !== "string" || !r.question) return null
    questions.push({
      question: r.question,
      topic: typeof r.topic === "string" ? r.topic : "",
      options: Array.isArray(r.options) ? r.options.filter((o): o is string => typeof o === "string") : undefined,
      answer: typeof r.answer === "string" ? r.answer : undefined,
      answer_index: typeof r.answer_index === "number" ? r.answer_index : undefined,
    })
  }
  return { questions, total: Math.round(d.total) }
}

export function SarvamQuizMix() {
  const [m, setM] = useState<QMix | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function load() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/quiz-mix")
      if (!res.ok) throw new Error(res.statusText)
      const norm = normalizeQMix(await res.json())
      if (!norm) throw new Error("mix unreadable")
      setM(norm)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "mix failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="qmix">
      <div className="cheat-head">
        <ListChecks aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Daily quiz mix</span>
        <button onClick={load} disabled={busy} className="chip" aria-label="Draw a new quiz mix" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} New mix
        </button>
      </div>
      {err ? <p className="qmix-err" aria-live="polite">{err}</p> : null}
      {!err && m && m.questions.length === 0 ? (
        <p className="qmix-empty">No weak topics yet. The mix appears once the heatmap or reviews have data.</p>
      ) : null}
      {!err && m && m.questions.length > 0 ? (
        <ol className="qmix-list">
          {m.questions.map((q, i) => (
            <li key={i} className="qmix-row">
              <span className="qmix-q">{q.question}</span>
              {q.topic ? <span className="qmix-topic">{q.topic}</span> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {m && m.questions.length > 0 ? (
        <p className="qmix-sum">{m.total} questions, weighted by weakness</p>
      ) : null}
    </div>
  )
}
