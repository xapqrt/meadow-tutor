import { useEffect, useState } from "react"
import { Layers, Loader2, RefreshCw } from "lucide-react"

/** Mastery mix: how the deck sits across SRS stages (new, learning,
 *  young, mature). Keyless store math. */
export type Mastery = { stages: { new: number; learning: number; young: number; mature: number }; total: number }

export function normalizeMastery(data: unknown): Mastery | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  const raw = d.stages
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const stages = { new: 0, learning: 0, young: 0, mature: 0 }
  for (const k of ["new", "learning", "young", "mature"] as const) {
    const v = r[k]
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null
    stages[k] = Math.round(v)
  }
  return { stages, total: Math.round(d.total) }
}

const SEGMENTS: { key: keyof Mastery["stages"]; label: string; color: string }[] = [
  { key: "new", label: "New", color: "#94A3B8" },
  { key: "learning", label: "Learning", color: "#C2410C" },
  { key: "young", label: "Young", color: "#4C9A6A" },
  { key: "mature", label: "Mature", color: "#166534" },
]

export function SarvamMastery() {
  const [m, setM] = useState<Mastery | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function load() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/mastery")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMastery(await res.json())
      if (!n) throw new Error("mastery unreadable")
      setM(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "mastery failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { load() }, [])

  const sum = m ? SEGMENTS.reduce((acc, s) => acc + m.stages[s.key], 0) : 0

  return (
    <div className="mastery">
      <div className="cheat-head">
        <Layers aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Mastery mix</span>
        <button onClick={load} disabled={busy} className="chip" aria-label="Reload mastery" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Reload
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {m ? (
        m.total === 0 ? (
          <p className="muted small">No cards yet. Add cards and the stages fill in.</p>
        ) : (
          <div className="mastery-body">
            <div className="mastery-bar" role="img" aria-label={`Mastery mix: ${SEGMENTS.map(s => `${m.stages[s.key]} ${s.label.toLowerCase()}`).join(", ")}`}>
              {SEGMENTS.map(s => (
                m.stages[s.key] > 0 ? (
                  <div key={s.key} className="mastery-seg" style={{ width: `${(m.stages[s.key] / sum) * 100}%`, background: s.color }} />
                ) : null
              ))}
            </div>
            <div className="mastery-legend">
              {SEGMENTS.map(s => (
                <div key={s.key} className="mastery-row">
                  <span className="mastery-dot" style={{ background: s.color }} aria-hidden="true" />
                  <span>{s.label}</span>
                  <span className="mastery-count">{m.stages[s.key]}</span>
                </div>
              ))}
            </div>
          </div>
        )
      ) : null}
    </div>
  )
}
