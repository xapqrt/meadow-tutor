import { useRef, useState } from "react"
import { Upload } from "lucide-react"

/** Deck import card: load a previously exported backup JSON back into the
 *  deck. Merge-only by design: new cards are added, existing cards are kept
 *  untouched, so an import can never lose anything. Keyless: one POST. */
export type ImportResult = { added: number; skipped: number; total: number }

export function normalizeImportResult(data: unknown): ImportResult | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && Number.isInteger(v) ? v : -1)
  const added = num(d.added)
  const skipped = num(d.skipped)
  const total = num(d.total)
  if (added < 0 || skipped < 0 || total < 0) return null
  return { added, skipped, total }
}

export function SarvamDeckImport() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setBusy(true)
    setStatus("")
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!parsed || typeof parsed !== "object") throw new Error("not a JSON object")
      const p = parsed as Record<string, unknown>
      if ((p.version !== undefined && p.version !== 1) || !p.cards || typeof p.cards !== "object") {
        throw new Error("not a meadow-tutor backup file")
      }
      const res = await fetch("/api/sarvam/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      })
      if (!res.ok) {
        const detail = await res.text()
        throw new Error(detail || res.statusText)
      }
      const n = normalizeImportResult(await res.json())
      if (!n) throw new Error("import result unreadable")
      setStatus(`Imported ${n.added} new card${n.added === 1 ? "" : "s"}, kept ${n.skipped} existing · deck now ${n.total} cards`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "import failed")
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  return (
    <div className="dimp">
      <div className="cheat-head">
        <Upload aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Deck import</span>
      </div>
      <label className="chip dimp-pick">
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} disabled={busy} />
        {busy ? "Importing…" : "Choose backup JSON"}
      </label>
      {status ? <p className="dimp-status" aria-live="polite">{status}</p> : (
        <p className="dimp-note">Merge-only: new cards are added, cards already in the deck stay untouched.</p>
      )}
    </div>
  )
}
