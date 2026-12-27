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

export function SarvamTeachBack() {
  const [topic, setTopic] = useState("")
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [res, setRes] = useState<TeachResult | null>(null)

  function check() {
    if (!topic.trim() || !text.trim()) {
      setErr("Topic aur explanation dono likho")
      return
    }
    setBusy(true); setErr(""); setRes(null)
    fetch("/api/sarvam/teach-back", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: topic.trim(), transcript_or_text: text.trim() }),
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
        <button onClick={check} disabled={busy} className="chip action">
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
