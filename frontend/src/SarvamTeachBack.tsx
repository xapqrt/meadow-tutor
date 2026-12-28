import { useState } from "react"
import { Mic, Loader2 } from "lucide-react"

/** Teach-back card: explain the topic in your words, get graded like a teacher.
 *  Coverage %, the gaps the examiner names, and a note. Keyless in mock. */
export type TeachGrade = {
  coverage?: number
  gaps?: string[]
  marks?: number
  examiner_note?: string
}
export type TeachResult = { transcript?: string; grade: TeachGrade }

export function normalizeTeachBack(data: unknown): TeachResult | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!d.grade || typeof d.grade !== "object") return null
  const g = d.grade as Record<string, unknown>
  const grade: TeachGrade = {}
  if (typeof g.coverage === "number") grade.coverage = g.coverage
  if (Array.isArray(g.gaps)) {
    grade.gaps = g.gaps.filter((x): x is string => typeof x === "string" && !!x)
  }
  if (typeof g.marks === "number") grade.marks = g.marks
  if (typeof g.examiner_note === "string" && g.examiner_note) grade.examiner_note = g.examiner_note
  const result: TeachResult = { grade }
  if (typeof d.transcript === "string" && d.transcript) result.transcript = d.transcript
  return result
}

// One-click judge demo: a bundled sample topic + explanation runs the exact
// same /api/sarvam/teach-back flow a typed explanation takes.
export const SAMPLE_TEACH = {
  topic: "Newton's laws of motion",
  text: "Newton's first law says a body stays at rest or in uniform motion unless a net force acts on it. The second law says F equals m times a, so the same force accelerates a lighter body more. The third law says every action has an equal and opposite reaction, like a rocket pushing gas down and rising up.",
}

export function SarvamTeachBack() {
  const [topic, setTopic] = useState("")
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [res, setRes] = useState<TeachResult | null>(null)

  function check(t: string = topic, x: string = text) {
    if (!t.trim() || !x.trim()) {
      setErr("Topic aur explanation dono likho")
      return
    }
    setBusy(true); setErr(""); setRes(null)
    fetch("/api/sarvam/teach-back", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t.trim(), transcript_or_text: x.trim() }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const n = normalizeTeachBack(await r.json())
        if (!n) throw new Error("No grade came back")
        setRes(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "teach-back failed"))
      .finally(() => setBusy(false))
  }

  return (
    <div className="teachback">
      <div className="cheat-head">
        <Mic aria-hidden="true" size={16} />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Teach-back topic"
          placeholder="Topic"
          className="cheat-notes"
          style={{ maxWidth: 160 }}
        />
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Your explanation"
        placeholder="Explain it in your own words, jaise dost ko samjha rahe ho"
        className="cheat-notes"
        rows={3}
      />
      <div>
        <button
          className="chip demo"
          onClick={() => { setTopic(SAMPLE_TEACH.topic); setText(SAMPLE_TEACH.text); setRes(null); check(SAMPLE_TEACH.topic, SAMPLE_TEACH.text) }}
          disabled={busy}
          aria-label="Try a sample teach-back"
        >Try a sample</button>
        <button onClick={() => check()} disabled={busy} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Check teach-back
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {res ? (
        <div className="cheat-body">
          <div className="myth-verdict">
            {res.grade.marks !== undefined ? `Marks ${res.grade.marks}/10` : "Graded"}
            {res.grade.coverage !== undefined ? ` · coverage ${res.grade.coverage}%` : ""}
          </div>
          {res.grade.gaps && res.grade.gaps.length ? (
            <div className="cheat-sec">
              <div className="cheat-sec-title">Gaps</div>
              <ul>
                {res.grade.gaps.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            </div>
          ) : null}
          {res.grade.examiner_note ? (
            <div className="myth-why">{res.grade.examiner_note}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
