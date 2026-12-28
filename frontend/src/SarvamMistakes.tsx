import { useEffect, useState } from "react"
import { Bug, Loader2 } from "lucide-react"
import { heatBucket } from "./SarvamHeatmap"

/** Mistake analyzer card: raw counts from the mistake diary, worst topic first,
 *  plus a one-line quick-log so a wrong answer gets written down while it is fresh. */
export type MistakeAnalysis = { total: number; by_topic: Record<string, number>; worst: string[] }

export function normalizeMistakeAnalysis(data: unknown): MistakeAnalysis | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || d.total < 0) return null
  const byTopic: Record<string, number> = {}
  if (d.by_topic && typeof d.by_topic === "object" && !Array.isArray(d.by_topic)) {
    for (const [topic, count] of Object.entries(d.by_topic as Record<string, unknown>)) {
      if (typeof count === "number" && count > 0 && topic.trim()) byTopic[topic.trim()] = count
    }
  }
  const worst = Array.isArray(d.worst)
    ? d.worst.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    : []
  return { total: d.total, by_topic: byTopic, worst }
}

export type RecentMistake = { topic: string; question: string; my: string | null; correct: string | null; ts: string }

export function normalizeRecentMistakes(data: unknown): RecentMistake[] {
  if (!data || typeof data !== "object") return []
  const items = (data as Record<string, unknown>).items
  if (!Array.isArray(items)) return []
  return items.flatMap((it) => {
    if (!it || typeof it !== "object") return []
    const d = it as Record<string, unknown>
    if (typeof d.topic !== "string" || typeof d.question !== "string") return []
    if (typeof d.ts !== "string" || !d.ts) return []
    const opt = (v: unknown) => (typeof v === "string" && v ? v : null)
    return [{ topic: d.topic, question: d.question, my: opt(d.my), correct: opt(d.correct), ts: d.ts }]
  })
}

export function SarvamMistakes() {
  const [analysis, setAnalysis] = useState<MistakeAnalysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [form, setForm] = useState({ topic: "", question: "", my: "", correct: "" })
  const [logMsg, setLogMsg] = useState("")
  const [recent, setRecent] = useState<RecentMistake[] | null>(null)
  const [deckMsg, setDeckMsg] = useState("")

  function load() {
    setBusy(true); setErr("")
    fetch("/api/sarvam/mistakes/analyze")
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        const n = normalizeMistakeAnalysis(await r.json())
        if (!n) throw new Error("bad analyze reply")
        setAnalysis(n)
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "analyze failed"))
      .finally(() => setBusy(false))
  }

  function loadRecent() {
    fetch("/api/sarvam/mistakes/recent")
      .then(async (r) => { if (!r.ok) throw new Error(r.statusText); setRecent(normalizeRecentMistakes(await r.json())) })
      .catch(() => setRecent([]))
  }

  function convert(r: RecentMistake) {
    if (!r.correct) return
    setBusy(true); setErr(""); setDeckMsg("")
    fetch("/api/sarvam/mistakes/convert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: r.topic, question: r.question, correct_answer: r.correct }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const j = await res.json()
        setDeckMsg(j.added ? "Added to deck" : "Already in deck")
        loadRecent()
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "convert failed"))
      .finally(() => setBusy(false))
  }

  useEffect(() => { load(); loadRecent() }, [])

  function log() {
    const t = form.topic.trim(), q = form.question.trim()
    if (!t || !q) return
    setBusy(true); setErr(""); setLogMsg("")
    fetch("/api/sarvam/mistakes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: t, question: q, my_answer: form.my.trim(), correct_answer: form.correct.trim(), note: "" }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.statusText)
        setLogMsg("Logged")
        setForm({ topic: "", question: "", my: "", correct: "" })
        load()
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "log failed"))
      .finally(() => setBusy(false))
  }

  const rows = analysis ? analysis.worst.map((t) => ({ topic: t, count: analysis.by_topic[t] ?? 0 })) : []
  return (
    <div className="mistan">
      <div className="cheat-head">
        <Bug aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Mistake analyzer</span>
        <button onClick={load} disabled={busy} className="chip action" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {analysis && analysis.total === 0 ? (
        <p className="muted small">No mistakes logged yet. Log one below and it counts here.</p>
      ) : null}
      {analysis && analysis.total > 0 ? (
        <p className="muted small">
          {analysis.total} logged. Worst: {rows.map((r) => `${r.topic} (${r.count})`).join(", ")}
        </p>
      ) : null}
      {rows.length ? (
        <div className="heat-rows">
          {rows.map((r) => (
            <div key={r.topic} className="heat-row">
              <span className="heat-topic">{r.topic}</span>
              <span className="heat-bar">
                <span className={`heat-fill heat-${heatBucket(r.count, rows[0].count)}`} style={{ width: `${Math.max(8, Math.round((r.count / rows[0].count) * 100))}%` }} />
              </span>
              <span className="cheat-risk">{r.count}</span>
            </div>
          ))}
        </div>
      ) : null}
      {recent && recent.length ? (
        <div className="mistan-recent">
          <p className="muted small">Recent mistakes</p>
          {recent.map((r) => (
            <div key={r.ts} className="mistan-rrow">
              <span className="mistan-rq">{r.topic}: {r.question}</span>
              <button className="chip" disabled={busy || !r.correct} onClick={() => convert(r)} aria-label={`Send ${r.question} to the deck`}>To deck</button>
            </div>
          ))}
          {deckMsg ? <p className="muted small" aria-live="polite">{deckMsg}</p> : null}
        </div>
      ) : null}
      <div className="mistan-log">
        <input className="cheat-input" aria-label="Mistake topic" placeholder="Topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
        <input className="cheat-input" aria-label="Question you got wrong" placeholder="Question you got wrong" value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} />
        <div className="mistan-two">
          <input className="cheat-input" aria-label="Your answer" placeholder="Your answer" value={form.my} onChange={(e) => setForm({ ...form, my: e.target.value })} />
          <input className="cheat-input" aria-label="Correct answer" placeholder="Correct answer" value={form.correct} onChange={(e) => setForm({ ...form, correct: e.target.value })} />
        </div>
        <button onClick={log} disabled={busy || !form.topic.trim() || !form.question.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Log mistake
        </button>
        {logMsg ? <span className="muted small" aria-live="polite"> {logMsg}</span> : null}
      </div>
    </div>
  )
}
