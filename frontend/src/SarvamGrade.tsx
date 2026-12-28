import { useState } from "react"
import { ClipboardCheck, Loader2 } from "lucide-react"

/** Grade card: write your answer, get marked the way an examiner marks, out of max marks. Keyless (mock provider). */
export type Grade = { marks: number; coverage: number | null; gaps: string[]; note: string }

export function normalizeGrade(data: unknown, maxMarks = 4): Grade | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.marks !== "number" || !Number.isFinite(d.marks) || d.marks < 0) return null
  const ceiling = maxMarks > 0 ? maxMarks : 4
  const coverage =
    typeof d.coverage === "number" && Number.isFinite(d.coverage) && d.coverage >= 0
      ? Math.min(100, Math.round(d.coverage))
      : null
  const gaps = Array.isArray(d.gaps)
    ? d.gaps.filter((g): g is string => typeof g === "string" && g.trim().length > 0)
    : []
  const note = typeof d.examiner_note === "string" ? d.examiner_note.trim() : ""
  return { marks: Math.min(d.marks, ceiling), coverage, gaps, note }
}

export const SAMPLE_GRADE = {
  q: "State Newton's first law of motion. Why does a passenger lurch forward when a bus stops suddenly?",
  a: "Newton's first law says an object keeps moving unless a force acts on it. When the bus stops, the passenger's body keeps moving forward because no force stopped it yet, so he lurches forward. Friction with the seat slows it a little.",
}

export function SarvamGrade() {
  const [q, setQ] = useState("")
  const [a, setA] = useState("")
  const [max, setMax] = useState(4)
  const [grade, setGrade] = useState<Grade | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  function mark(qq?: string, aa?: string) {
    const question = (qq ?? q).trim()
    const answer = (aa ?? a).trim()
    if (!question || !answer) return
    const ceiling = max > 0 ? max : 4
    setBusy(true)
    setErr("")
    setGrade(null)
    fetch("/api/sarvam/grade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, student_answer: answer, max_marks: ceiling }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const n = normalizeGrade(await r.json(), ceiling)
        if (!n) throw new Error("bad grade reply")
        setGrade(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "grade failed"))
      .finally(() => setBusy(false))
  }

  return (
    <div className="sgrade">
      <div className="cheat-head">
        <ClipboardCheck aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Board-style grading</span>
      </div>
      <textarea
        className="cheat-notes"
        aria-label="Question to grade"
        placeholder="Question, jaisa examiner poochhega"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <textarea
        className="cheat-notes"
        aria-label="Your written answer"
        placeholder="Tumhara answer, jaisa exam me likha"
        value={a}
        onChange={(e) => setA(e.target.value)}
      />
      <div className="sgrade-row">
        <input
          aria-label="Maximum marks"
          className="cheat-input sgrade-max"
          type="number"
          min={1}
          max={100}
          value={max}
          onChange={(e) => setMax(Number(e.target.value) || 0)}
        />
        <button
          onClick={() => {
            setQ(SAMPLE_GRADE.q)
            setA(SAMPLE_GRADE.a)
            setMax(4)
            mark(SAMPLE_GRADE.q, SAMPLE_GRADE.a)
          }}
          disabled={busy}
          className="chip demo"
          aria-label="Try a sample grade"
        >
          Try a sample
        </button>
        <button onClick={() => mark()} disabled={busy || !q.trim() || !a.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Mark it
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {grade ? (
        <div className="sgrade-out">
          <p className="sgrade-score">
            {grade.marks.toFixed(1)} / {max > 0 ? max : 4} marks
            {grade.coverage !== null ? (
              <span className="cheat-risk"> | {grade.coverage}% coverage</span>
            ) : null}
          </p>
          {grade.coverage !== null ? (
            <div className="heat-bar">
              <span className="heat-fill" style={{ width: `${Math.max(4, grade.coverage)}%` }} />
            </div>
          ) : null}
          {grade.gaps.length ? (
            <ul className="sgrade-gaps">
              {grade.gaps.map((g, i) => (
                <li key={i}>{g}</li>
              ))}
            </ul>
          ) : null}
          {grade.note ? <p className="sgrade-note">{grade.note}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
