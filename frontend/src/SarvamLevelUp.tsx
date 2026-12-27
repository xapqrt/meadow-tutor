import { useEffect, useRef, useState, type CSSProperties } from "react"
import { Loader2, RefreshCw, Trophy } from "lucide-react"

/** Level up card: XP and level earned from the SRS review history,
 *  with an animated progress bar and a confetti burst on level-up. Keyless. */
export type LevelXp = {
  totalReviews: number
  correct: number
  xp: number
  level: number
  xpIntoLevel: number
  xpForNext: number
}

export function normalizeXp(data: unknown): LevelXp | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null)
  const totalReviews = num(d.total_reviews)
  const correct = num(d.correct)
  const xp = num(d.xp)
  const level = num(d.level)
  const xpIntoLevel = num(d.xp_into_level)
  const xpForNext = num(d.xp_for_next)
  if (totalReviews === null || correct === null || xp === null || level === null || xpIntoLevel === null || xpForNext === null) return null
  return { totalReviews, correct, xp, level, xpIntoLevel, xpForNext }
}

export type ConfettiPiece = { left: number; delay: number; hue: number; rot: number; size: number }

/** Deterministic confetti layout: the same level always paints the same burst. */
export function confettiPieces(level: number, count = 14): ConfettiPiece[] {
  const pieces: ConfettiPiece[] = []
  for (let i = 0; i < count; i++) {
    pieces.push({
      left: Math.round((i * 7.3 + level * 13.7) % 100),
      delay: (i % 5) * 70,
      hue: (i * 37 + level * 23) % 360,
      rot: ((i * 53) % 140) - 70,
      size: 6 + (i % 3) * 2,
    })
  }
  return pieces
}

export function SarvamLevelUp() {
  const [s, setS] = useState<LevelXp | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [pop, setPop] = useState(false)
  const [burst, setBurst] = useState(false)
  const prevLevel = useRef<number | null>(null)

  async function refresh() {
    setBusy(true); setErr("")
    try {
      const res = await fetch("/api/sarvam/level-xp")
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeXp(await res.json())
      if (!n) throw new Error("level unreadable")
      if (prevLevel.current !== null && n.level > prevLevel.current) {
        setPop(true)
        setBurst(true)
      }
      prevLevel.current = n.level
      setS(n)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "level failed")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { refresh() }, [])

  useEffect(() => {
    if (!burst) return
    const t = setTimeout(() => setBurst(false), 1600)
    return () => clearTimeout(t)
  }, [burst])

  return (
    <section className={"card lvup" + (pop ? " lvup-pop" : "")}>
      <header className="lvup-head">
        <div>
          <h3>Level up</h3>
          <p className="lvup-sub">XP from every grading in your deck history</p>
        </div>
        <button className="ghost" onClick={refresh} aria-label="Refresh level" disabled={busy}>
          {busy ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />}
        </button>
      </header>
      {err && <p className="lvup-err" aria-live="polite">{err}</p>}
      {!s && !err && <p className="muted" aria-live="polite">Loading level…</p>}
      {s && (
        <div className="lvup-body">
          <div className="lvup-badge">
            <Trophy size={22} />
            <span>Level {s.level}</span>
          </div>
          <div className="lvup-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.xpIntoLevel}>
            <div className="lvup-fill" style={{ width: `${s.xpIntoLevel}%` }} />
          </div>
          <p className="lvup-line">{s.xp} XP · {s.xpIntoLevel}/100 into level {s.level} · {s.xpForNext} XP to next</p>
          {pop && <p className="lvup-cheer">Level up! New level {s.level} reached.</p>}
        </div>
      )}
      {burst && s && (
        <div className="lvup-confetti" aria-hidden="true">
          {confettiPieces(s.level).map((p, i) => {
            const style = {
              left: `${p.left}%`,
              background: `hsl(${p.hue} 85% 60%)`,
              width: p.size,
              height: p.size * 1.6,
              animationDelay: `${p.delay}ms`,
              "--rot": `${p.rot}deg`,
            } as CSSProperties
            return <span key={i} style={style} />
          })}
        </div>
      )}
    </section>
  )
}
