import { useEffect, useState } from "react"
import { Scissors, Loader2, RefreshCw } from "lucide-react"

/** Mistake types: deterministic error lens on the mistake diary - blank vs
 *  sign flip vs digit slip vs concept gap. Keyless store math. */
export type MistakeTypes = {
  total: number
  buckets: { blank: number; sign: number; slip: number; concept: number }
  biggest: "blank" | "sign" | "slip" | "concept" | null
  rows: { ts: string | null; topic: string; question: string; kind: string }[]
}

const KINDS = ["blank", "sign", "slip", "concept"] as const

export function normalizeMistakeTypes(data: unknown): MistakeTypes | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.total !== "number" || !Number.isFinite(d.total) || d.total < 0) return null
  const b = d.buckets
  if (!b || typeof b !== "object") return null
  const bb = b as Record<string, unknown>
  const buckets = { blank: 0, sign: 0, slip: 0, concept: 0 }
  for (const k of KINDS) {
    const v = bb[k]
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null
    buckets[k] = Math.round(v)
  }
  if (buckets.blank + buckets.sign + buckets.slip + buckets.concept !== Math.round(d.total)) return null
  const biggest = d.biggest
  if (biggest !== null && (typeof biggest !== "string" || !(KINDS as readonly string[]).includes(biggest))) return null
  const rows: MistakeTypes["rows"] = []
  if (!Array.isArray(d.rows)) return null
  for (const x of d.rows) {
    if (!x || typeof x !== "object") return null
    const r = x as Record<string, unknown>
    if (typeof r.topic !== "string" || typeof r.question !== "string") return null
    if (typeof r.kind !== "string" || !(KINDS as readonly string[]).includes(r.kind)) return null
    rows.push({ ts: typeof r.ts === "string" ? r.ts : null, topic: r.topic, question: r.question, kind: r.kind })
  }
  return { total: Math.round(d.total), buckets, biggest: biggest === null ? null : (biggest as MistakeTypes["biggest"]), rows }
}

const KIND_LABEL: Record<string, string> = {
  blank: "left blank",
  sign: "sign flip",
  slip: "digit slip",
  concept: "concept gap",
}

export function SarvamMistakeTypes() {
  const [t, setT] = useState<MistakeTypes | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/mistake-types")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMistakeTypes(await res.json())
      if (!n) throw new Error("mistake types unreadable")
      setT(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "mistake types failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="mtype">
      <div className="cheat-head">
        <Scissors aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Mistake types</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh mistake types" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {t ? (
        t.total === 0 ? (
          <p className="muted small">No mistakes logged yet. Add one in the mistake diary and the split shows up here.</p>
        ) : (
          <div className="mtype-body">
            <ul className="mtype-rows">
              {KINDS.map((k) => (
                <li key={k}>
                  <span className={"mtype-kind mtype-" + k}>{KIND_LABEL[k]}</span>
                  <span className="mtype-count">{t.buckets[k]}</span>
                  <span className="mtype-bar" aria-hidden="true"><span style={{ width: `${t.total ? Math.round((100 * t.buckets[k]) / t.total) : 0}%` }} /></span>
                </li>
              ))}
            </ul>
            <p className="muted small">
              {t.biggest ? `Biggest bucket: ${KIND_LABEL[t.biggest]}. ` : ""}
              Rules: empty answer, sign flip (same size, opposite sign), digit slip (same digits or same text), everything else a concept gap.
            </p>
            {t.rows.length ? (
              <ul className="mtype-list">
                {t.rows.map((r, i) => (
                  <li key={i}><span className={"mtype-kind mtype-" + r.kind}>{KIND_LABEL[r.kind]}</span> {r.topic}: {r.question}</li>
                ))}
              </ul>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  )
}
