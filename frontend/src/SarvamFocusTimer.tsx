import { useEffect, useRef, useState } from "react"
import { Timer } from "lucide-react"

/** Focus timer: classic 25/5 study blocks on the desk. Pure frontend, keyless,
 *  session count lives in localStorage and resets each day. */
export const FOCUS_SECS = 25 * 60
export const BREAK_SECS = 5 * 60

export type FocusState = {
  mode: "focus" | "break"
  secsLeft: number
  sessions: number
  running: boolean
}

/** One tick of the timer. Auto-flips mode at zero; a finished focus block counts one session. */
export function tickFocus(s: FocusState): FocusState {
  if (!s.running) return s
  if (s.secsLeft > 1) return { ...s, secsLeft: s.secsLeft - 1 }
  if (s.mode === "focus")
    return { mode: "break", secsLeft: BREAK_SECS, sessions: s.sessions + 1, running: true }
  return { mode: "focus", secsLeft: FOCUS_SECS, sessions: s.sessions, running: true }
}

export function fmtFocus(secs: number): string {
  const m = Math.floor(secs / 60)
  const r = secs % 60
  return `${m}:${String(r).padStart(2, "0")}`
}

export function focusPct(s: FocusState): number {
  const total = s.mode === "focus" ? FOCUS_SECS : BREAK_SECS
  return Math.round(((total - s.secsLeft) / total) * 100)
}

const STORE_KEY = "mt.focus"

function loadToday(): number {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}")
    if (raw && raw.day === new Date().toDateString() && typeof raw.sessions === "number")
      return raw.sessions
  } catch { /* fresh start */ }
  return 0
}

export function SarvamFocusTimer() {
  const [s, setS] = useState<FocusState>({
    mode: "focus", secsLeft: FOCUS_SECS, sessions: loadToday(), running: false,
  })
  const ref = useRef<FocusState>(s)
  ref.current = s

  useEffect(() => {
    if (!s.running) return
    const t = setInterval(() => {
      const next = tickFocus(ref.current)
      setS(next)
      if (next.sessions !== ref.current.sessions)
        localStorage.setItem(STORE_KEY, JSON.stringify({ day: new Date().toDateString(), sessions: next.sessions }))
    }, 1000)
    return () => clearInterval(t)
  }, [s.running])

  const pct = focusPct(s)
  return (
    <div className="ftimer">
      <div className="cheat-head">
        <Timer aria-hidden="true" size={16} />
        <span className="cheat-sec-title">Focus timer</span>
      </div>
      <div className="ftimer-row">
        <div
          className="ftimer-ring"
          style={{ background: `conic-gradient(#2d6a4f ${pct}%, #e6ede8 0)` }}
        >
          <div className="ftimer-face">
            <span className="ftimer-mode">{s.mode === "focus" ? "focus" : "break"}</span>
            <span className="ftimer-time">{fmtFocus(s.secsLeft)}</span>
          </div>
        </div>
        <div className="ftimer-side">
          <p className="ftimer-note">{s.sessions} focus block{s.sessions === 1 ? "" : "s"} today</p>
          <div className="ftimer-btns">
            <button className="chip action" onClick={() => setS((x) => ({ ...x, running: !x.running }))}>
              {s.running ? "Pause" : "Start"}
            </button>
            <button className="chip" onClick={() => setS((x) => ({ ...x, mode: "focus", secsLeft: FOCUS_SECS, running: false }))}>
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
