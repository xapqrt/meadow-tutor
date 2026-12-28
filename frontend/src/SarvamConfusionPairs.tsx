import { useEffect, useState } from "react"
import { JUMP_LABELS, jumpTo } from "./jumpnav"
import { Loader2, RefreshCw, Shuffle } from "lucide-react"

/** Confusion pairs card: topics that keep tripping on the SAME question,
 *  grouped from the mistake diary, so revision can contrast them side by
 *  side. Keyless. */
export type ConfusionPair = { topics: [string, string]; sharedQuestions: number; contrast?: string }
export type ConfusionData = { pairs: ConfusionPair[]; total: number }

export function normalizeConfusion(data: unknown): ConfusionData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const total = typeof d.total === "number" && Number.isFinite(d.total) && d.total >= 0 ? d.total : null
  if (total === null || !Array.isArray(d.pairs)) return null
  const pairs: ConfusionPair[] = []
  for (const p of d.pairs) {
    if (!p || typeof p !== "object") return null
    const row = p as Record<string, unknown>
    if (!Array.isArray(row.topics) || row.topics.length !== 2) return null
    const [a, b] = row.topics
    const n = typeof row.shared_questions === "number" && Number.isFinite(row.shared_questions) && row.shared_questions > 0 ? row.shared_questions : null
    if (typeof a !== "string" || !a || typeof b !== "string" || !b || n === null) return null
    const contrast = typeof row.contrast === "string" && row.contrast.trim() ? row.contrast : undefined
    pairs.push({ topics: [a, b], sharedQuestions: n, contrast })
  }
  return { pairs, total }
}

export function SarvamConfusionPairs() {
  const [d, setD] = useState<ConfusionData | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/confusion-pairs")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeConfusion(await res.json())
      if (!n) throw new Error("confusion pairs unreadable")
      setD(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "confusion pairs failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="streakcard">
      <div className="cheat-head">
        <Shuffle aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Confused topics</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh confused topics" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {d ? (
        d.pairs.length > 0 ? (
          <div className="streakcard-rows">
            {d.pairs.map((p) => (
              <div key={p.topics.join("|")} className="streakcard-row">
                <strong>{p.topics[0]} and {p.topics[1]} keep tripping on the same question</strong>
                <span>{p.sharedQuestions} shared question{p.sharedQuestions === 1 ? "" : "s"}</span>
                {p.contrast ? <span className="streakcard-note">{p.contrast}</span> : null}
              </div>
            ))}
          </div>
        ) : (
          <div>
            <p className="streakcard-note">No cross-topic stumbles yet. Log mistakes in the diary and the pairs show up here.</p>
            <button className="chip" onClick={() => jumpTo(Math.max(0, JUMP_LABELS.indexOf("Drill")))}>Open the weakest-topic drill</button>
          </div>
        )
      ) : null}
    </div>
  )
}
