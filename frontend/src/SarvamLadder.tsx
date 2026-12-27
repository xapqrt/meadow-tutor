import { useEffect, useState } from "react"
import { Loader2, ChevronsUp } from "lucide-react"

/** One topic climbed in three depths: like I'm 5, like I'm 15, full JEE rigour. */
export type LadderData = { topic: string; eli5: string; eli15: string; jee: string }

/** Adapter between the /api/sarvam/ladder JSON and the card. Junk-tolerant on purpose:
 *  the mock and the live Sarvam reply flow through this same path. */
export function normalizeLadder(data: unknown): LadderData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const topic = typeof d.topic === "string" ? d.topic : ""
  const ladder = d.ladder
  if (!ladder || typeof ladder !== "object") return null
  const l = ladder as Record<string, unknown>
  const pick = (k: string) => (typeof l[k] === "string" ? (l[k] as string) : "")
  const eli5 = pick("eli5"), eli15 = pick("eli15"), jee = pick("jee")
  if (!eli5 && !eli15 && !jee) return null
  return { topic, eli5, eli15, jee }
}

export function SarvamLadder() {
  const [topic, setTopic] = useState("Optics")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [data, setData] = useState<LadderData | null>(null)
  useEffect(() => { void go() }, [])

  async function go() {
    const t = topic.trim()
    if (!t) return
    setBusy(true); setErr(""); setData(null)
    try {
      const res = await fetch("/api/sarvam/ladder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: t }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeLadder(await res.json())
      if (!n) throw new Error("No explanation came back")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not build the ladder")
    } finally {
      setBusy(false)
    }
  }

  const levels: [string, string][] = data
    ? [["Like I'm 5", data.eli5], ["Like I'm 15", data.eli15], ["JEE level", data.jee]]
    : []

  return (
    <div className="ladder">
      <div className="ladder-row">
        <input
          className="ladder-input"
          value={topic}
          aria-label="Concept to climb"
          placeholder="Any concept — climb it three ways"
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void go() }}
        />
        <button className="chip action" onClick={() => void go()} disabled={busy || !topic.trim()}>
          {busy ? <Loader2 aria-hidden="true" size={13} className="spin" /> : <ChevronsUp aria-hidden="true" size={13} />} {busy ? "Climbing…" : "Ladder"}
        </button>
      </div>
      {err && <p className="photoquiz-err" aria-live="polite">{err}</p>}
      {data && (
        <div className="ladder-steps">
          {levels.map(([label, text]) =>
            text ? (
              <div key={label} className="photoquiz-short">
                <p><b>{label}</b></p>
                <p className="muted">{text}</p>
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  )
}
