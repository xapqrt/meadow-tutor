import { useEffect, useState } from "react"
import { Download, Loader2, RefreshCw } from "lucide-react"

/** Deck backup card: one-click JSON backup of the whole study store —
 *  cards, SRS schedule state and grading history. Keyless: the info line
 *  is one GET of store math, the download link streams the raw store. */
export type DeckExport = {
  total: number
  reviews: number
  topics: number
  bytes: number
}

export function normalizeDeckExport(data: unknown): DeckExport | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)
  const total = num(d.total)
  const reviews = num(d.reviews)
  const topics = num(d.topics)
  const bytes = num(d.bytes)
  if (total === null || reviews === null || topics === null || bytes === null) return null
  if (d.version !== 1) return null
  return { total, reviews, topics, bytes }
}

export function SarvamDeckExport() {
  const [info, setInfo] = useState<DeckExport | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/exportinfo")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDeckExport(await res.json())
      if (!n) throw new Error("export info unreadable")
      setInfo(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "export info failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const kb = info ? (info.bytes / 1024).toFixed(1) : null

  return (
    <div className="dexp">
      <div className="cheat-head">
        <Download aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Deck backup</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh deck backup info" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {info ? (
        <div className="dexp-body">
          <p className="dexp-row">{info.total} cards across {info.topics} topics · {info.reviews} gradings included</p>
          <p className="dexp-row">Backup size {kb} KB · cards, schedule state, history</p>
          <p className="dexp-link">
            <a href="/api/sarvam/export" download="meadow-tutor-backup.json">Download backup JSON</a>
          </p>
        </div>
      ) : null}
    </div>
  )
}
