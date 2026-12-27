import { useEffect, useState } from "react"
import { Library, Loader2 } from "lucide-react"

/** Question bank: pull a chapter's stored questions (MCQ + short answer) and
 *  reveal answers on tap. Keyless mock path, same adapter discipline as speed round. */
export type BankMcq = { kind: "mcq"; id: string; question: string; options: string[]; answer_index: number; why?: string }
export type BankShort = { kind: "short"; id: string; question: string; answer: string }
export type BankQuestion = BankMcq | BankShort
export type BankData = { topic: string; questions: BankQuestion[] }

export function normalizeQuestionBank(data: unknown): BankData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.questions)) return null
  const qs: BankQuestion[] = []
  for (const q of d.questions) {
    if (!q || typeof q !== "object") continue
    const r = q as Record<string, unknown>
    if (typeof r.question !== "string" || !r.question) continue
    const id = typeof r.id === "string" ? r.id : String(qs.length)
    if (
      Array.isArray(r.options) &&
      r.options.every((o) => typeof o === "string") &&
      typeof r.answer_index === "number" &&
      Number.isInteger(r.answer_index) &&
      r.answer_index >= 0 &&
      r.answer_index < r.options.length
    ) {
      qs.push({
        kind: "mcq",
        id,
        question: r.question,
        options: r.options as string[],
        answer_index: r.answer_index,
        why: typeof r.why === "string" ? r.why : undefined,
      })
    } else if (typeof r.answer === "string" && r.answer) {
      qs.push({ kind: "short", id, question: r.question, answer: r.answer })
    }
  }
  if (!qs.length) return null
  return { topic: typeof d.topic === "string" ? d.topic : "", questions: qs }
}

export function SarvamQuestionBank() {
  const [topic, setTopic] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [bank, setBank] = useState<BankData | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  useEffect(() => { load("Optics") }, [])

  function load(sel?: string) {
    const t = (typeof sel === "string" && sel.trim()) || topic.trim() || "Optics"
    setBusy(true); setErr(""); setBank(null); setOpen(new Set())
    fetch("/api/sarvam/question-bank", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const n = normalizeQuestionBank(await res.json())
        if (!n) throw new Error("No questions came back")
        setBank(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "bank failed"))
      .finally(() => setBusy(false))
  }

  function toggle(id: string) {
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  return (
    <div className="qbank">
      <div className="sround-head">
        <Library aria-hidden="true" size={16} />
        <input value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Question bank chapter" placeholder="Chapter" className="myth-topic" />
        <button onClick={() => load()} disabled={busy || !topic.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} {bank ? "Reload" : "Load questions"}
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {bank
        ? bank.questions.map((q) => (
            <button key={q.id} className="qbank-q" onClick={() => toggle(q.id)}>
              <span className="qbank-qtext">{q.question}</span>
              {open.has(q.id) ? (
                q.kind === "mcq" ? (
                  <span className="qbank-a">
                    {q.options.map((o, i) => (
                      <span key={i} className={i === q.answer_index ? "qbank-opt right" : "qbank-opt"}>{o}</span>
                    ))}
                    {q.why ? <span className="myth-why">{q.why}</span> : null}
                  </span>
                ) : (
                  <span className="myth-why">{q.answer}</span>
                )
              ) : (
                <span className="qbank-hint">tap to reveal</span>
              )}
            </button>
          ))
        : null}
    </div>
  )
}
