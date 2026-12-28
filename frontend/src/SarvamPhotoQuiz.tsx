import { useRef, useState } from "react"
import { Camera, Loader2 } from "lucide-react"
import { Quiz } from "./Studio"

/** What one photo of notes turns into: mcqs feed the interactive quiz, shorts are read-and-check. */
export type PhotoQuizData = {
  notesText: string
  mcqs: { q: string; options: string[]; answer: number; explain: string }[]
  shorts: { q: string; a: string }[]
}

/** Adapter between the /api/sarvam/notes-quiz JSON and the app quiz shape. Junk-tolerant on purpose:
 *  the mock and the live Sarvam reply flow through this same path. */
export function normalizeQuiz(data: unknown): PhotoQuizData {
  const out: PhotoQuizData = { notesText: "", mcqs: [], shorts: [] }
  if (!data || typeof data !== "object") return out
  const d = data as Record<string, unknown>
  out.notesText = typeof d.notes_text === "string" ? d.notes_text : ""
  const quiz = d.quiz
  if (!quiz || typeof quiz !== "object") return out
  const qs = (quiz as Record<string, unknown>).questions
  if (!Array.isArray(qs)) return out
  for (const raw of qs) {
    if (!raw || typeof raw !== "object") continue
    const q = raw as Record<string, unknown>
    const text = typeof q.question === "string" ? q.question : ""
    if (!text) continue
    if (q.type === "mcq" && Array.isArray(q.options) && typeof q.answer_index === "number") {
      out.mcqs.push({
        q: text,
        options: q.options.map(String),
        answer: q.answer_index,
        explain: typeof q.why === "string" ? q.why : "",
      })
    } else if (q.type === "short" && typeof q.answer === "string") {
      out.shorts.push({ q: text, a: q.answer })
    }
  }
  return out
}


// One-click judge demo: the bundled sample photo runs the exact same
// /api/sarvam/notes-quiz flow a real camera photo takes.
export const SAMPLE_PHOTO_URL = "/sample-notes.png"

export function bytesToFile(blob: Blob, name: string): File {
  return new File([blob], name, { type: blob.type || "image/png" })
}

export async function samplePhoto(): Promise<File> {
  const res = await fetch(SAMPLE_PHOTO_URL)
  if (!res.ok) throw new Error(res.statusText)
  return bytesToFile(await res.blob(), "sample-notes.png")
}

export function SarvamPhotoQuiz() {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [data, setData] = useState<PhotoQuizData | null>(null)

  const go = async (file: File) => {
    setBusy(true)
    setErr(null)
    setData(null)
    try {
      const bytes = await file.arrayBuffer()
      const res = await fetch("/api/sarvam/notes-quiz", { method: "POST", body: bytes })
      if (!res.ok) throw new Error(res.statusText)
      setData(normalizeQuiz(await res.json()))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not read the photo")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="photoquiz">
      <button className="chip action" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? <Loader2 aria-hidden="true" size={13} className="spin" /> : <Camera aria-hidden="true" size={13} />} {busy ? "Reading…" : "Photo quiz"}
      </button>
      <button className="chip demo" onClick={() => { samplePhoto().then(go).catch((e: unknown) => setErr(e instanceof Error ? e.message : "sample photo failed")) }} disabled={busy} aria-label="Try a sample photo">Try a sample photo</button>
      {err && <p className="photoquiz-err" aria-live="polite">{err}</p>}
      {data && (
        <div>
          {data.mcqs.length > 0 && <Quiz title="Photo quiz" questions={data.mcqs} onClose={() => setData(null)} />}
          {data.shorts.map((s, i) => (
            <div key={i} className="photoquiz-short">
              <p>{s.q}</p>
              <p className="muted">{s.a}</p>
            </div>
          ))}
        </div>
      )}
      <input ref={input} aria-label="Upload photo for quiz" type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) void go(f)
        e.target.value = ""
      }} />
    </div>
  )
}
