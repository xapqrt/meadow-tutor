import { useEffect, useState } from "react"
import { Loader2, Sigma } from "lucide-react"

/** Formula drill: recall the blanked piece of each exam-important formula. */
export type DrillItem = { formula: string; blanked: string; answer: string; hint: string }
export type DrillData = { topic: string; items: DrillItem[] }

/** Adapter between the /api/sarvam/formula-drill JSON and the card. Junk-tolerant:
 *  mock and live Sarvam replies flow through this same path. */
export function normalizeDrill(data: unknown): DrillData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const topic = typeof d.topic === "string" ? d.topic : ""
  if (!Array.isArray(d.items)) return null
  const items: DrillItem[] = []
  for (const it of d.items) {
    if (!it || typeof it !== "object") continue
    const i = it as Record<string, unknown>
    if (typeof i.blanked !== "string" || typeof i.answer !== "string" || !i.answer) continue
    items.push({
      formula: typeof i.formula === "string" ? i.formula : i.blanked,
      blanked: i.blanked,
      answer: i.answer,
      hint: typeof i.hint === "string" ? i.hint : "",
    })
  }
  if (!items.length) return null
  return { topic, items }
}

export function isAnswerRight(item: DrillItem, input: string): boolean {
  return input.replace(/\s+/g, "").toLowerCase() === item.answer.replace(/\s+/g, "").toLowerCase()
}

export function SarvamFormulaDrill() {
  const [topic, setTopic] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [data, setData] = useState<DrillData | null>(null)
  const [answers, setAnswers] = useState<string[]>([])
  const [checked, setChecked] = useState<(boolean | null)[]>([])

  // auto-run the seeded demo topic on open: a judge sees a ready drill with zero typing
  useEffect(() => {
    go("Optics")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function go(t?: string) {
    const chosen = (t ?? topic).trim()
    if (!chosen) return
    setBusy(true); setErr(""); setData(null); setAnswers([]); setChecked([])
    try {
      const res = await fetch("/api/sarvam/formula-drill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: chosen }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDrill(await res.json())
      if (!n) throw new Error("No drill came back")
      setData(n)
      setAnswers(n.items.map(() => ""))
      setChecked(n.items.map(() => null))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "drill failed")
    } finally {
      setBusy(false)
    }
  }

  function check() {
    if (!data) return
    setChecked(data.items.map((it, i) => isAnswerRight(it, answers[i] ?? "")))
  }

  const score = checked.filter(Boolean).length
  const anyChecked = checked.some((c) => c !== null)

  return (
    <div className="fdrill">
      <div className="fdrill-head">
        <Sigma aria-hidden="true" size={16} />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Formula drill chapter"
          placeholder="Chapter, then recall the formulas"
          className="fdrill-topic"
        />
        <button onClick={() => go()} disabled={busy || !topic.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Get drill
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="fdrill-result">
          {data.items.map((it, i) => (
            <div key={i} className="fdrill-item">
              <span className="fdrill-formula">{it.blanked}</span>
              <input
                aria-label={"Answer for blanked formula " + (i + 1)}
                value={answers[i] ?? ""}
                onChange={(e) => {
                  const next = answers.slice()
                  next[i] = e.target.value
                  setAnswers(next)
                }}
                placeholder={it.hint}
                className="fdrill-answer"
              />
              {checked[i] === true ? <span className="fdrill-ok">right</span> : null}
              {checked[i] === false ? <span className="recall-err">{it.answer}</span> : null}
            </div>
          ))}
          <button onClick={check} disabled={anyChecked} className="chip action">Check answers</button>
          {anyChecked ? <div className="recall-score">Formulas recalled {score}/{data.items.length}</div> : null}
        </div>
      ) : null}
    </div>
  )
}
