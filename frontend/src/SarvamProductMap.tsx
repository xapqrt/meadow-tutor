import { useEffect, useState } from "react"
import { Boxes, Loader2 } from "lucide-react"

/** Product map card: which Sarvam model powers each feature, straight from the API.
 *  Empty list = the feature is fully keyless (no model needed). */
export type ProductMap = { products: { feature: string; models: string[] }[] }

const FEATURE_LABELS: Record<string, string> = {
  voice_revision: "Voice revision",
  notes_to_quiz: "Notes to quiz",
  eli5_hinglish: "ELI5 Hinglish",
  spaced_repetition: "Spaced repetition",
  doubt_solver: "Doubt solver",
  jee_exam_mode: "JEE exam mode",
  teach_back: "Teach back",
  mistake_diary: "Mistake diary",
  daily_audio_revision: "Daily audio revision",
  mistake_heatmap: "Mistake heatmap",
  exam_countdown: "Exam countdown",
  cheat_sheet: "Cheat sheet",
  panic_mode: "Panic mode",
  marking_scheme_sim: "Marking scheme sim",
  audio_flashcards: "Audio flashcards",
  explanation_ladder: "Explanation ladder",
  free_recall: "Free recall",
  formula_drill: "Formula drill",
  myth_check: "Myth check",
}

export function featureLabel(name: string): string {
  return FEATURE_LABELS[name] ?? name.replace(/_/g, " ")
}

/** Adapter between the /api/sarvam/product-map JSON and the card. Junk-tolerant:
 *  rows need a string key and a string-array value. */
export function normalizeProductMap(data: unknown): ProductMap {
  if (!data || typeof data !== "object") return { products: [] }
  const d = data as Record<string, unknown>
  const rows = d.products && typeof d.products === "object" ? d.products : {}
  const products: ProductMap["products"] = []
  for (const [feature, value] of Object.entries(rows as Record<string, unknown>)) {
    if (feature.trim().length === 0) continue
    if (!Array.isArray(value)) continue
    const models = value.filter((m): m is string => typeof m === "string" && m.trim().length > 0)
    if (value.length > 0 && models.length === 0) continue
    products.push({ feature, models })
  }
  return { products }
}

export function SarvamProductMap() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [map, setMap] = useState<ProductMap | null>(null)
  useEffect(() => { go() }, [])

  async function go() {
    setBusy(true); setErr(""); setMap(null)
    try {
      const res = await fetch("/api/sarvam/product-map")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeProductMap(await res.json())
      if (n.products.length === 0) throw new Error("No product map came back")
      setMap(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not load the product map")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pmap">
      <div className="cheat-head">
        <Boxes aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Feature map</span>
      </div>
      {!map ? (
        <button onClick={go} disabled={busy} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Show model map
        </button>
      ) : (
        <div className="pmap-body">
          <ul className="pmap-rows">
            {map.products.map((p) => (
              <li key={p.feature}>
                <span className="pmap-feat">{featureLabel(p.feature)}</span>
                <span className="pmap-models">{p.models.length ? p.models.join(" + ") : "keyless"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
    </div>
  )
}
