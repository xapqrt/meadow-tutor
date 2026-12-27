import { useEffect, useState } from "react"
import { Film, Loader2 } from "lucide-react"

/** Video-lesson card: the plan the mp4 lesson renderer films (MT-7b). Keyless (mock
 *  provider) - the same card films real lessons once the renderer lands. */
export type VideoBeat = { chapter: string; script: string }
export type VideoLesson = { topic: string; minutes: number; beats: VideoBeat[]; hook: string }

/** Adapter between the /api/sarvam/video-lesson JSON and the card. Junk-tolerant:
 *  rows without a chapter name or a script line are dropped, not crashed on. */
export function normalizeVideoLesson(data: unknown): VideoLesson | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.topic !== "string" || d.topic.trim().length === 0) return null
  const rows = Array.isArray(d.beats) ? d.beats : []
  const beats: VideoBeat[] = []
  for (const row of rows) {
    if (!row || typeof row !== "object") continue
    const r = row as Record<string, unknown>
    if (typeof r.chapter !== "string" || r.chapter.trim().length === 0) continue
    if (typeof r.script !== "string" || r.script.trim().length === 0) continue
    beats.push({ chapter: r.chapter, script: r.script })
  }
  if (beats.length === 0) return null
  return {
    topic: d.topic,
    minutes: typeof d.minutes === "number" && d.minutes > 0 ? d.minutes : 6,
    beats,
    hook: typeof d.hook === "string" ? d.hook : "",
  }
}

export function SarvamVideoLesson() {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [topic, setTopic] = useState("")
  const [lesson, setLesson] = useState<VideoLesson | null>(null)
  useEffect(() => { go() }, [])

  async function go(sel?: string) {
    setBusy(true); setErr(""); setLesson(null)
    try {
      const t = (typeof sel === "string" && sel.trim()) || topic.trim() || "Optics"
      const res = await fetch("/api/sarvam/video-lesson?topic=" + encodeURIComponent(t))
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeVideoLesson(await res.json())
      if (!n) throw new Error("No lesson plan came back")
      setLesson(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not build the lesson plan")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="vlesson">
      <div className="cheat-head">
        <Film aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Video lesson</span>
      </div>
      {!lesson ? (
        <div className="vlesson-form">
          <input value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Video lesson topic" placeholder="topic e.g. thermodynamics" />
          <button onClick={() => go()} disabled={busy} className="chip action">
            {busy ? <Loader2 aria-hidden="true" className="spin" size={14} /> : null} Plan lesson
          </button>
          {err ? <p className="vlesson-err" aria-live="polite">{err}</p> : null}
        </div>
      ) : (
        <div className="vlesson-body">
          <div className="vlesson-poster">
            <Film aria-hidden="true" size={20} />
            <strong>{lesson.topic}</strong>
            <span>{lesson.minutes} min · {lesson.beats.length} beats · mp4 renderer next</span>
          </div>
          {lesson.hook ? <p className="vlesson-hook">"{lesson.hook}"</p> : null}
          <ul className="vlesson-beats">
            {lesson.beats.map((b, i) => (
              <li key={b.chapter + i} className="vlesson-beat">
                <span className="vlesson-num">{i + 1}</span>
                <div>
                  <strong>{b.chapter}</strong>
                  <p>{b.script}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
