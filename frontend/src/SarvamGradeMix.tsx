import { useEffect, useState } from "react"
import { Loader2, PieChart, RefreshCw } from "lucide-react"

/** Answer-rating mix card: how every grading in the deck felt — the
 *  again/hard/good/easy split across all card history, with the again-rate.
 *  Keyless: one GET, pure store math on the backend. */
export type GradeMix = {
  counts: { again: number; hard: number; good: number; easy: number }
  reviews: number
  again_rate: number
}

export function normalizeGradeMix(data: unknown): GradeMix | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : -1)
  const c = d.counts
  if (!c || typeof c !== "object") return null
  const cc = c as Record<string, unknown>
  const again = num(cc.again)
  const hard = num(cc.hard)
  const good = num(cc.good)
  const easy = num(cc.easy)
  if (again < 0 || hard < 0 || good < 0 || easy < 0) return null
  const reviews = num(d.reviews)
  if (reviews < 0) return null
  if (again + hard + good + easy !== reviews) return null
  const rate = d.again_rate
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 100) return null
  return { counts: { again, hard, good, easy }, reviews, again_rate: rate }
}

const SEGMENTS: { key: keyof GradeMix["counts"]; label: string; color: string }[] = [
  { key: "again", label: "again", color: "#dc2626" },
  { key: "hard", label: "hard", color: "#d97706" },
  { key: "good", label: "good", color: "#0ea5e9" },
  { key: "easy", label: "easy", color: "#16a34a" },
]

export function SarvamGradeMix() {
  const [mix, setMix] = useState<GradeMix | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true)
    setErr("")
    try {
      const res = await fetch("/api/sarvam/grademix")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeGradeMix(await res.json())
      if (!n) throw new Error("grade mix unreadable")
      setMix(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "grade mix failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <div className="gmix">
      <div className="cheat-head">
        <PieChart aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Grade mix</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh grade mix" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {mix ? (
        mix.reviews === 0 ? (
          <p className="gmix-note">No gradings yet. Grade a card in Review and the mix fills in.</p>
        ) : (
          <div className="gmix-body">
            <div className="gmix-bar" aria-hidden="true">
              {SEGMENTS.filter(s => mix.counts[s.key] > 0).map(s => (
                <span key={s.key} style={{ width: `${(mix.counts[s.key] / mix.reviews) * 100}%`, background: s.color }} />
              ))}
            </div>
            <div className="gmix-rows">
              {SEGMENTS.map(s => (
                <div className="gmix-row" key={s.key}>
                  <span>{s.label}</span>
                  <strong>{mix.counts[s.key]} ({Math.round((mix.counts[s.key] / mix.reviews) * 100)}%)</strong>
                </div>
              ))}
            </div>
            <p className="gmix-note">{mix.reviews} gradings · {mix.again_rate}% landed on again</p>
          </div>
        )
      ) : null}
    </div>
  )
}
