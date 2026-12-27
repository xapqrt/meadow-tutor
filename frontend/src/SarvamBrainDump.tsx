import { useEffect, useState } from "react"
import { Loader2, Brain } from "lucide-react"

/** Brain dump: write everything you remember, see what your recall missed. */
export type BrainDumpData = {
  topic: string
  score: number
  covered: string[]
  missing: string[]
}

/** Adapter between the /api/sarvam/recall JSON and the card. Junk-tolerant on purpose:
 *  the mock and the live Sarvam reply flow through this same path. */
export function normalizeBrainDump(data: unknown): BrainDumpData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const topic = typeof d.topic === "string" ? d.topic : ""
  const score = typeof d.score === "number" && Number.isFinite(d.score) ? d.score : null
  if (score === null) return null
  const pick = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
  const covered = pick(d.covered)
  const missing = pick(d.missing)
  if (!covered.length && !missing.length) return null
  return { topic, score: Math.max(0, Math.min(100, Math.round(score))), covered, missing }
}

export function SarvamBrainDump() {
  const [topic, setTopic] = useState("Optics")
  const [dump, setDump] = useState("topic core definition first: light bends entering glass. give the key formula, snells law n1 sin i = n2 sin r. show one worked example step with real numbers. mock point: skip the common mistake, revisit signs later")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [data, setData] = useState<BrainDumpData | null>(null)
  useEffect(() => { go() }, [])

  async function go() {
    const t = topic.trim(), b = dump.trim()
    if (!t || !b) return
    setBusy(true); setErr(""); setData(null)
    try {
      const res = await fetch("/api/sarvam/recall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: t, dump: b }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeBrainDump(await res.json())
      if (!n) throw new Error("No recall check came back")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "recall failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="braindump">
      <div className="braindump-head">
        <Brain aria-hidden="true" size={16} />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Brain dump topic"
          placeholder="Topic, then dump everything you remember"
          className="braindump-topic"
        />
      </div>
      <textarea
        value={dump}
        onChange={(e) => setDump(e.target.value)}
        aria-label="Brain dump notes"
        placeholder="Brain dump: keywords, formulas, steps - anything you remember"
        rows={3}
        className="braindump-dump"
      />
      <button onClick={go} disabled={busy || !topic.trim() || !dump.trim()} className="chip action">
        {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Check recall
      </button>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="braindump-result">
          <div className="recall-score">
            Recall {data.score}% {data.score >= 80 ? "- solid" : data.score >= 50 ? "- half there" : "- revisit this one"}
          </div>
          {data.missing.length ? (
            <div className="recall-missing">Missed: {data.missing.join(" | ")}</div>
          ) : (
            <div className="recall-missing">Nothing missed - all key points hit.</div>
          )}
        </div>
      ) : null}
    </div>
  )
}
