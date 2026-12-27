import { useEffect, useState } from "react"
import { Loader2, Target } from "lucide-react"

/** Misconception buster: state what you believe, get a fact-check, the fix,
 *  and one retest item so the correction sticks. */
export type MythVerdict = "true" | "false" | "partial"
export type MythData = {
  topic: string
  claim: string
  verdict: MythVerdict
  why: string
  fix: string
  retest: { question: string; options: string[]; answer_index: number } | null
}

export function normalizeMyth(data: unknown): MythData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const verdict = d.verdict
  if (verdict !== "true" && verdict !== "false" && verdict !== "partial") return null
  if (typeof d.why !== "string" || !d.why) return null
  let retest: MythData["retest"] = null
  if (d.retest && typeof d.retest === "object") {
    const r = d.retest as Record<string, unknown>
    if (typeof r.question === "string" && Array.isArray(r.options) &&
        r.options.every((o) => typeof o === "string") &&
        typeof r.answer_index === "number" && Number.isInteger(r.answer_index)) {
      retest = { question: r.question, options: r.options as string[], answer_index: r.answer_index }
    }
  }
  return {
    topic: typeof d.topic === "string" ? d.topic : "",
    claim: typeof d.claim === "string" ? d.claim : "",
    verdict,
    why: d.why,
    fix: typeof d.fix === "string" ? d.fix : "",
    retest,
  }
}

const LABEL: Record<MythVerdict, string> = { true: "True", false: "Not true", partial: "Half right" }

export function SarvamMythCheck() {
  const [topic, setTopic] = useState("")
  const [claim, setClaim] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [data, setData] = useState<MythData | null>(null)
  const [picked, setPicked] = useState<number | null>(null)

  // auto-run the seeded demo claim on open: a judge sees verdict + fix + retest with zero typing
  useEffect(() => {
    go("Optics", "Light always travels in a straight line")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function go(t?: string, c?: string) {
    const tt = (t ?? topic).trim(), cc = (c ?? claim).trim()
    if (!tt || !cc) return
    setBusy(true); setErr(""); setData(null); setPicked(null)
    try {
      const res = await fetch("/api/sarvam/myth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: tt, claim: cc }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeMyth(await res.json())
      if (!n) throw new Error("No verdict came back")
      setData(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "check failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="myth">
      <div className="myth-head">
        <Target aria-hidden="true" size={16} />
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          aria-label="Myth check chapter"
          placeholder="Chapter"
          className="myth-topic"
        />
        <input
          value={claim}
          onChange={(e) => setClaim(e.target.value)}
          aria-label="Your claim"
          placeholder="Write what you believe is true"
          className="myth-claim"
        />
        <button onClick={() => go()} disabled={busy || !topic.trim() || !claim.trim()} className="chip action">
          {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Check it
        </button>
      </div>
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {data ? (
        <div className="myth-result">
          <div className={`myth-verdict myth-${data.verdict}`}>{LABEL[data.verdict]}</div>
          <div className="myth-why">{data.why}</div>
          {data.fix ? <div className="myth-fix">{data.fix}</div> : null}
          {data.retest ? (
            <div className="myth-retest">
              <div>{data.retest.question}</div>
              <div className="myth-options">
                {data.retest.options.map((o, i) => {
                  const revealed = picked !== null
                  const isAnswer = i === data.retest?.answer_index
                  const cls = revealed ? (isAnswer ? "myth-opt right" : picked === i ? "myth-opt wrong" : "myth-opt") : "myth-opt"
                  return (
                    <button key={i} className={cls} onClick={() => setPicked(i)} disabled={revealed}>
                      {o}
                    </button>
                  )
                })}
              </div>
              {picked !== null ? (
                <div className={picked === data.retest?.answer_index ? "fdrill-ok" : "recall-err"}>
                  {picked === data.retest?.answer_index ? "Retest passed" : "Read the fix above, then try again tomorrow"}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
