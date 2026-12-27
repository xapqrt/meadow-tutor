import { useEffect, useState } from "react"
import { ScrollText, Loader2 } from "lucide-react"

/** Cheat sheet card: turns a chapter (plus optional notes) into a one-page
 *  sheet of must-know points and formulas for the night before. Keyless in mock. */
export type CheatSection = { title: string; points: string[] }
export type CheatData = { topic: string; sections: CheatSection[] }

export function normalizeCheatSheet(data: unknown, topicFallback = ""): CheatData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const sections: CheatSection[] = []
  if (Array.isArray(d.sections)) {
    for (const s of d.sections) {
      if (!s || typeof s !== "object") continue
      const r = s as Record<string, unknown>
      if (typeof r.title !== "string" || !r.title) continue
      const points: string[] = []
      if (Array.isArray(r.points)) {
        for (const p of r.points) {
          if (typeof p === "string" && p) points.push(p)
        }
      }
      if (points.length) sections.push({ title: r.title, points })
    }
  }
  if (!sections.length) {
    const bullets = Array.isArray(d.bullets)
      ? d.bullets.filter((b): b is string => typeof b === "string" && !!b)
      : []
    const formulas = Array.isArray(d.formulas)
      ? d.formulas.filter((f): f is string => typeof f === "string" && !!f)
      : []
    if (bullets.length) sections.push({ title: "Must know", points: bullets })
    if (formulas.length) sections.push({ title: "Formulas", points: formulas })
  }
  if (!sections.length) return null
  const topic = typeof d.topic === "string" && d.topic ? d.topic : topicFallback
  return { topic, sections }
}

export function SarvamCheatSheet() {
  const [topic, setTopic] = useState("Optics")
  const [notes, setNotes] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [sheet, setSheet] = useState<CheatData | null>(null)
  useEffect(() => { generate() }, [])

  function generate() {
    const t = topic.trim()
    if (!t) return
    setBusy(true); setErr(""); setSheet(null)
    fetch("/api/sarvam/cheat-sheet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t, notes_text: notes }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const n = normalizeCheatSheet(await res.json(), t)
        if (!n) throw new Error("No usable sheet came back")
        setSheet(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "cheat sheet failed"))
      .finally(() => setBusy(false))
  }

  return (
    <div className="cheat">
      <div className="cheat-head">
        <ScrollText aria-hidden="true" size={16} />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Cheat sheet chapter"
          placeholder="Chapter"
          className="myth-topic"
        />
        <button onClick={generate} disabled={busy || !topic.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} {sheet ? "Regenerate" : "Make cheat sheet"}
        </button>
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        aria-label="Optional notes"
        placeholder="Optional: paste your notes and the sheet builds from them"
        className="cheat-notes"
      />
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {sheet ? (
        <div className="cheat-body">
          <div className="myth-verdict">Cheat sheet: {sheet.topic}</div>
          {sheet.sections.map((s, i) => (
            <div key={i} className="cheat-sec">
              <div className="cheat-sec-title">{s.title}</div>
              <ul>
                {s.points.map((p, j) => <li key={j}>{p}</li>)}
              </ul>
            </div>
          ))}
          <div className="myth-why">One page. Skim it, then let the review card drill what you missed.</div>
        </div>
      ) : null}
    </div>
  )
}
