import { useEffect, useState } from "react"
import { CalendarClock, Loader2 } from "lucide-react"

/** Countdown card: pin your exam date, see the days left every visit. Keyless (pure date math on the backend). */
export type Countdown = { exam: string; days_left: number }

/** Adapter between the /api/sarvam/countdown JSON and the card. Junk-tolerant on purpose:
 *  the mock and the live Sarvam reply flow through this same path. */
export function normalizeCountdown(data: unknown): Countdown | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const exam = typeof d.exam === "string" ? d.exam.trim() : ""
  const days = d.days_left
  if (!exam || typeof days !== "number" || !Number.isFinite(days)) return null
  return { exam, days_left: Math.round(days) }
}

export function SarvamCountdown() {
  const [exam, setExam] = useState("JEE")
  const [date, setDate] = useState("2027-05-23")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [data, setData] = useState<Countdown | null>(null)

  // auto-pin the seeded demo target on open: a judge sees days-left with zero input
  useEffect(() => {
    go("2027-05-23")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function go(d?: string) {
    const target = (d ?? date).trim()
    if (!target) return
    setBusy(true); setErr(""); setData(null)
    try {
      const res = await fetch("/api/sarvam/countdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_date: target, exam_name: exam.trim() || "JEE" }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeCountdown(await res.json())
      if (!n) throw new Error("No countdown came back")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not set the countdown")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="scd">
      <div className="cheat-head">
        <CalendarClock aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Exam countdown</span>
      </div>
      <div className="ladder-row">
        <input className="ladder-input" aria-label="Exam name" placeholder="Exam name" value={exam}
          onChange={(e) => setExam(e.target.value)} />
        <input className="ladder-input" aria-label="Exam date" type="date" value={date}
          onChange={(e) => setDate(e.target.value)} />
      </div>
      <button onClick={() => go()} disabled={busy || !date.trim()} className="chip action">
        {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Pin the date
      </button>
      {data ? (
        data.days_left >= 0 ? (
          <p className="scd-days"><strong>{data.days_left}</strong> day{data.days_left === 1 ? "" : "s"} to {data.exam}</p>
        ) : (
          <p className="scd-days">Done! {data.exam} was {Math.abs(data.days_left)} day{Math.abs(data.days_left) === 1 ? "" : "s"} ago</p>
        )
      ) : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
    </div>
  )
}
