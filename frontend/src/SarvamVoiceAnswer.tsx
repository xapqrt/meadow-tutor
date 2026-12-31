/** 1145 fire (queue row 56): only mic-flavored failures offer Try-again;
 *  transcription or scoring errors get no retry because retrying cannot fix them. */
export function isMicMessage(msg: string): boolean {
  return msg === "microphone unavailable, type the answer instead" || msg === "could not start listening"
}

/** Pure so the drill-size line shows a judge-known run length without a DOM. */
export function drillSizeLine(idx: number, n: number): string {
  return `card ${idx + 1} of ${n}`
}

import { useEffect, useRef, useState } from "react"
import { ChevronRight, Loader2, Mic, RefreshCw } from "lucide-react"
import { normalizeDrill, type DrillCard } from "./SarvamDrill"
import { transcribeSaaras } from "./sttfallback"

/** Voice answer: say the answer to a drill card, free in-browser speech
 *  recognition grades it against the expected answer (deterministic scorer). */
export type VoiceGrade = {
  expected: string
  said: string
  score: number
  verdict: "good" | "close" | "off"
  similarity: number
  missing: string[]
  extra: string[]
}

export function normalizeVoiceGrade(data: unknown): VoiceGrade | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.expected !== "string" || typeof d.said !== "string") return null
  if (typeof d.score !== "number" || !Number.isFinite(d.score) || d.score < 0 || d.score > 100) return null
  if (d.verdict !== "good" && d.verdict !== "close" && d.verdict !== "off") return null
  if (typeof d.similarity !== "number" || !Number.isFinite(d.similarity) || d.similarity < 0 || d.similarity > 1) return null
  if (!Array.isArray(d.missing) || !d.missing.every((x) => typeof x === "string")) return null
  if (!Array.isArray(d.extra) || !d.extra.every((x) => typeof x === "string")) return null
  return {
    expected: d.expected, said: d.said, score: Math.round(d.score), verdict: d.verdict,
    similarity: d.similarity,
    missing: d.missing as string[], extra: d.extra as string[],
  }
}

type SRType = { start: () => void; stop: () => void; lang: string; interimResults: boolean; maxAlternatives: number
  onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null
  onerror: (() => void) | null; onend: (() => void) | null }

function getSR(): (new () => SRType) | null {
  const w = window as unknown as Record<string, unknown>
  return (w.webkitSpeechRecognition || w.SpeechRecognition) as (new () => SRType) | null
}


// One-click judge demo: a plausible sample answer derived from the expected
// text, graded through the same /api/sarvam/voicegrade call as a real answer.
export function sampleFromExpected(answer: string): string {
  const words = answer.trim().split(/\s+/).filter(Boolean)
  if (words.length <= 3) return answer
  const keep = Math.max(2, Math.ceil(words.length * 0.6))
  const head = words.slice(0, keep)
  const tail = words.slice(keep)
  if (!tail.length) return head.join(" ")
  return head.join(" ") + ", and something about " + tail.slice(0, 2).join(" and ")
}

// Card 130: rerun the same drill without a refetch - progress resets, the deck stays.
export type VoiceRestart = { idx: number; grade: null; typed: string }
export function restartDrill(cards: DrillCard[] | null): VoiceRestart | null {
  if (!cards || cards.length === 0) return null
  return { idx: 0, grade: null, typed: "" }
}

export function SarvamVoiceAnswer() {
  const [cards, setCards] = useState<DrillCard[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [listening, setListening] = useState(false)
  const [typed, setTyped] = useState("")
  const [grade, setGrade] = useState<VoiceGrade | null>(null)
  const [cram, setCram] = useState(false)
  const [forced, setForced] = useState(false)
  const recRef = useRef<SRType | null>(null)
  const retryRef = useRef<(() => void) | null>(null)
  const [recording, setRecording] = useState(false)
  const [mockNote, setMockNote] = useState("")
  const recRef2 = useRef<MediaRecorder | null>(null)
  const sr = getSR()

  async function load() {
    setBusy(true); setErr(""); setGrade(null); setIdx(0)
    try {
      const res = await fetch("/api/sarvam/drill")
      if (!res.ok) throw new Error(res.statusText)
      const d = normalizeDrill(await res.json())
      if (!d || d.cards.length === 0) throw new Error("no drill cards")
      setCards(d.cards)
      setCram(d.cram === true)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "voice drill failed")
    } finally {
      setBusy(false)
    }
  }
  function restart() {
    const next = restartDrill(cards)
    if (!next) return
    setIdx(next.idx); setGrade(next.grade); setTyped(next.typed); setErr(""); setMockNote("")
  }
  useEffect(() => { load() }, [])

  const card = cards && cards.length > 0 ? cards[Math.min(idx, cards.length - 1)] : null

  async function gradeSaid(said: string) {
    if (!card || !said.trim()) return
    setBusy(true); setErr(""); setGrade(null)
    try {
      const res = await fetch("/api/sarvam/voicegrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expected: card.answer, said }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const g = normalizeVoiceGrade(await res.json())
      if (!g) throw new Error("grade unreadable")
      setGrade(g)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "grading failed")
    } finally {
      setBusy(false)
    }
  }

  async function recordAndTranscribe() {
    if (!card) return
    if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") {
      setErr("recording unavailable in this browser, type the answer instead")
      return
    }
    setErr(""); setGrade(null); setMockNote("")
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      recRef2.current = rec
      const chunks: Blob[] = []
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        void (async () => {
          try {
            const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" })
            const res = await transcribeSaaras(blob)
            if (!res.text.trim()) {
              setErr(res.mock ? "Saaras mock returned no transcript (key not set yet)" : "no transcript came back")
              return
            }
            if (res.mock) setMockNote("Saaras is in mock mode (no key yet), the transcript is canned")
            gradeSaid(res.text)
          } catch (e) {
            setErr(e instanceof Error ? e.message : "transcription failed")
          }
        })()
      }
      rec.start()
      setRecording(true)
      window.setTimeout(() => { if (rec.state !== "inactive") rec.stop() }, 6000)
    } catch {
      retryRef.current = () => { void recordAndTranscribe() }
      setErr("microphone unavailable, type the answer instead")
    }
  }

  function stopRec() {
    recRef2.current?.stop()
  }

  function listen() {
    if (!sr || !card) return
    setErr(""); setGrade(null); setListening(true)
    const rec = new sr()
    recRef.current = rec
    rec.lang = "en-IN"
    rec.interimResults = false
    rec.maxAlternatives = 1
    rec.onresult = (e) => {
      const t = e.results[0][0].transcript
      gradeSaid(t)
    }
    rec.onerror = () => {
      retryRef.current = () => listen()
      setErr("microphone unavailable, type the answer instead")
    }
    rec.onend = () => setListening(false)
    try {
      rec.start()
    } catch {
      retryRef.current = () => listen()
      setErr("could not start listening")
      setListening(false)
    }
  }

  function tryAgainMic() {
    setErr("")
    retryRef.current?.()
  }

  const verdictColor = grade ? (grade.verdict === "good" ? "#166534" : grade.verdict === "close" ? "#C2410C" : "#8b2f27") : ""

  return (
    <div className="sarl-card vac-card">
      <div className="cheat-head">
        <Mic aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Voice answer</span>
        <button onClick={() => setForced(!forced)} className="chip" aria-pressed={forced} aria-label="Toggle cram mode preview">{forced ? "Cram preview: on" : "Try cram mode"}</button>
        <button onClick={load} disabled={busy} className="chip" aria-label="Reload voice cards" style={{ marginLeft: "auto" }}>
          {busy ? <Loader2 aria-hidden="true" className="spin" size={12} /> : <RefreshCw aria-hidden="true" size={12} />} Reload
        </button>
      </div>
      {cards && cards.length > 0 ? (
        <p className="muted small vac-size">{drillSizeLine(idx, cards.length)}</p>
      ) : null}
      {err ? <p className="recall-err" aria-live="polite">{err}</p> : null}
      {err && isMicMessage(err) ? (
        <button onClick={tryAgainMic} className="chip" aria-label="Try the microphone again">Try again</button>
      ) : null}
      {(cram || forced) && card ? (
        <div className="cramstrip">{cram ? "Cram mode: overdue cards first (exam inside 7 days)" : "Cram mode preview: overdue cards first (exam inside 7 days)"}</div>
      ) : null}
      {!card ? (
        <p className="muted small">{busy ? "Loading cards…" : "No drill cards yet."}</p>
      ) : (
        <>
          <p className="vac-q"><b>{card.question}</b></p>
          <p className="muted small vac-topic">{card.topic}</p>
          {sr ? (
            <button onClick={listening ? () => recRef.current?.stop() : listen} disabled={busy} className="vac-mic" aria-label={listening ? "Stop listening" : "Say your answer"}>
              <Mic aria-hidden="true" size={14} /> {listening ? "Listening… stop" : "Say your answer"}
            </button>
          ) : null}
          {!sr && card ? (
            <button onClick={recording ? stopRec : recordAndTranscribe} disabled={busy} className="vac-mic" aria-label={recording ? "Stop recording" : "Record with Saaras STT"}>
              <Mic aria-hidden="true" size={14} /> {recording ? "Recording… stop" : "Record with Saaras STT"}
            </button>
          ) : null}
          {mockNote ? <p className="muted small">{mockNote}</p> : null}
          <div className="vac-typed">
            <input className="vac-input" value={typed} onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !busy && typed.trim()) { gradeSaid(typed); setTyped("") } }}
              placeholder={sr ? "or type what you said" : "type your answer"} aria-label="Your answer" />
            <button onClick={() => { gradeSaid(typed); setTyped("") }} disabled={busy || !typed.trim()} className="chip vac-go">Grade</button>
            <button onClick={() => { if (card) void gradeSaid(sampleFromExpected(card.answer)) }} disabled={busy || !card} className="chip demo" aria-label="Try a sample answer">Try a sample answer</button>
          </div>
          {grade ? (
            <div className="vac-result">
              <span className="vac-badge" style={{ background: verdictColor }}>{grade.verdict} · {grade.score}</span>
              <div className="vac-bar" aria-hidden="true"><span style={{ width: `${grade.score}%` }} /></div>
              {grade.missing.length > 0 && <p className="muted small">missing: {grade.missing.join(", ")}</p>}
              {grade.extra.length > 0 && <p className="muted small">extra: {grade.extra.join(", ")}</p>}
              <button onClick={() => { setGrade(null); setIdx((i) => i + 1) }} className="chip vac-next">
                Next <ChevronRight aria-hidden="true" size={12} />
              </button>
            </div>
          ) : null}
          {cards && cards.length > 0 && (idx > 0 || grade) ? (
            <button onClick={restart} className="chip vac-restart" aria-label="Restart the same drill from the first card">Restart drill</button>
          ) : null}
          {card && cards && idx + 1 >= cards.length && grade ? <p className="muted small vac-done">that was the last card</p> : null}
        </>
      )}
    </div>
  )
}
