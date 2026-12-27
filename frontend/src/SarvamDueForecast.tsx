import { useEffect, useState } from "react"
import { CalendarDays, Loader2, RefreshCw } from "lucide-react"

/** Due-load card: how many cards come due on each of the next 7 days.
 *  Keyless store math. */
export type DueForecast = { days: string[]; counts: number[]; total: number }

export function normalizeDueForecast(data: unknown): DueForecast | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.days) || !Array.isArray(d.counts)) return null
  if (d.days.length !== d.counts.length || d.days.length === 0) return null
  const counts = d.counts.map((c) => (typeof c === "number" && Number.isFinite(c) && c >= 0 ? Math.round(c) : -1))
  if (counts.some((c) => c < 0)) return null
  if (!d.days.every((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x))) return null
  return { days: d.days as string[], counts, total: counts.reduce((a, b) => a + b, 0) }
}

const WDAY = ["S", "M", "T", "W", "T", "F", "S"]

export function SarvamDueForecast() {
  const [f, setF] = useState<DueForecast | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/dueforecast")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeDueForecast(await res.json())
      if (!n) throw new Error("forecast unreadable")
      setF(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "forecast failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const max = f ? Math.max(1, ...f.counts) : 1
  return (
    <div className="dfc">
      <div className="cheat-head">
        <CalendarDays aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Due load</span>
        <button onClick={refresh} disabled={busy} className="chip" aria-label="Refresh due load" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Refresh
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {f ? (
        <div className="dfc-body">
          <div className="dfc-bars" role="img" aria-label={`Cards due over the next 7 days: ${f.counts.join(", ")}`}>
            {f.counts.map((c, i) => (
              <div key={f.days[i]} className="dfc-col">
                <div className="dfc-bar-wrap">
                  <div className="dfc-bar" style={{ height: `${Math.max(3, Math.round((c / max) * 36))}px` }} />
                </div>
                <span className="dfc-count">{c}</span>
                <span className="dfc-wday">{WDAY[new Date(f.days[i] + "T12:00:00").getDay()]}</span>
              </div>
            ))}
          </div>
          <p className="dfc-note">
            {f.total === 0
              ? "Nothing scheduled in the next 7 days."
              : `${f.total} card${f.total === 1 ? "" : "s"} due in the next 7 days, first day includes overdue.`}
          </p>
        </div>
      ) : null}
    </div>
  )
}
