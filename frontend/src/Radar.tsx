/**
 * 10-Second "First-Move Radar" Gym:
 * Train strategic JEE problem-recognition without grinding algebra.
 * Click trigger words, hit 1-4 in <10s to lock the opening move, Enter for next round.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type RadarResult, type RadarRound } from './api'

function highlightTriggers(text: string, triggers: string[]) {
  if (!triggers.length) return text
  const escaped = triggers.filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!escaped.length) return text
  const re = new RegExp(`(${escaped.join('|')})`, 'gi')
  return text.split(re).map((part, i) =>
    triggers.some((t) => t.toLowerCase() === part.toLowerCase())
      ? <mark key={i} className="radar-xray-hit">{part}</mark>
      : part,
  )
}

export function RadarGym({ docId, onClose }: { docId: number; onClose: () => void }) {
  const [round, setRound] = useState<RadarRound | null>(null)
  const [result, setResult] = useState<RadarResult | null>(null)
  const [left, setLeft] = useState(10.0)
  const [picked, setPicked] = useState<string[]>([])
  const [seen, setSeen] = useState<number[]>([])
  const [loading, setLoading] = useState(true)
  const [artsAligned, setArtsAligned] = useState(false)
  const [artsStreak, setArtsStreak] = useState<{ streak_fast: number; retired: boolean } | null>(null)
  const t0 = useRef(0)
  const chooseRef = useRef<(idx: number) => void>(() => {})

  const loadNext = useCallback(async (skipList: number[]) => {
    setLoading(true)
    setResult(null)
    setPicked([])
    try {
      const r = await api.radarNext(docId, skipList)
      setRound(r)
      setLeft(!r.empty ? (r.time_limit ?? 10) : 10)
      t0.current = performance.now()
    } finally {
      setLoading(false)
    }
  }, [docId])

  useEffect(() => {
    let dead = false
    api.radarNext(docId, []).then((r) => {
      if (dead) return
      setRound(r)
      setLeft(!r.empty ? (r.time_limit ?? 10) : 10)
      t0.current = performance.now()
    }).finally(() => { if (!dead) setLoading(false) })
    return () => { dead = true }
  }, [docId])

  const choose = useCallback(async (choiceIdx: number) => {
    if (!round || round.empty || result) return
    const secs = (performance.now() - t0.current) / 1000
    const res = await api.radarAttempt(docId, {
      q_id: round.q_id,
      choice: choiceIdx,
      correct_index: round.correct_index,
      seconds: secs,
      picked_triggers: picked,
    })
    setResult(res)
    void api.artsRecord(docId, { family_id: `radar_${docId}_${round.q_id % 5}`, correct: res.correct, rt_ms: secs * 1000, target_rt_ms: 4000 })
      .then((a) => setArtsStreak({ streak_fast: a.streak_fast, retired: a.retired })).catch(() => {})
    setSeen((s) => [...s, round.q_id])
  }, [round, result, docId, picked])

  useEffect(() => { chooseRef.current = (i) => { void choose(i) } }, [choose])

  useEffect(() => {
    if (loading || result || !round || round.empty || !artsAligned) return
    const limit = round.time_limit ?? 10
    const id = window.setInterval(() => {
      const elapsed = (performance.now() - t0.current) / 1000
      const rem = Math.max(0, limit - elapsed)
      setLeft(rem)
      if (rem <= 0) {
        window.clearInterval(id)
        chooseRef.current(-1)
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [loading, result, round, artsAligned])

  // Keyboard: 1-4 pick opening move, Enter loads next round
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.metaKey || e.ctrlKey || e.altKey || loading || !round || round.empty || !artsAligned) return
      if (!result && ['1', '2', '3', '4'].includes(e.key)) {
        const i = Number(e.key) - 1
        if (i < round.options.length) chooseRef.current(i)
      } else if (result && e.key === 'Enter') {
        e.preventDefault()
        void loadNext(seen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [loading, round, result, seen, loadNext, artsAligned])

  const toggleWord = (w: string) => {
    setPicked((p) => (p.includes(w) ? p.filter((x) => x !== w) : [...p.slice(-2), w]))
  }

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">10-second first-move radar</span>
          <h2>Spot the trigger clues — pick the opening move</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

      {loading && <div className="v2-loading">Loading next JEE skeleton…</div>}
      {!loading && round?.empty && <div className="mui-callout mui-callout-info">{round.message || 'No practice questions for this chapter yet; they are being built from your workbook.'}</div>}

      {!loading && round && !round.empty && !artsAligned && (
        <div className="ed-section ns-card" data-testid="radar-rau-gate">
          <div className="ns-eyebrow">Rau Phase 1 · Sense-Making Gate (Before ARTS Fluency)</div>
          <p className="ed-muted" style={{ margin: '6px 0 10px' }}>
            Perceptual fluency drills only transfer when structural cues are mapped first. Before starting the 10-second RT-adaptive clock, lock the mapping rule for <strong>{round.concept}</strong>: identify the invariant structural trigger in the prompt (constraint, symmetry, conservation law, or boundary condition) before matching it to an opening move.
          </p>
          <button
            type="button"
            className="ed-primary"
            data-testid="radar-start-btn"
            onClick={() => {
              const fam = `radar_${docId}_${round.q_id % 5}`
              void api.artsAlign(docId, fam).catch(() => {})
              t0.current = performance.now()
              setLeft(round.time_limit ?? 10)
              setArtsAligned(true)
            }}
          >
            Lock Structural Mapping &amp; Start ARTS Clock
          </button>
        </div>
      )}

      {!loading && round && !round.empty && artsAligned && (
        <div className="ed-section">
          {artsStreak && (
            <div className="ns-badge-row" style={{ marginBottom: 8 }}>
              <span className="ns-badge">ARTS Fast-Hit (&lt;4s): {artsStreak.streak_fast}/3</span>
              {artsStreak.retired && <span className="ns-badge is-ok">Family Retired</span>}
            </div>
          )}
          <div className="radar-top">
            <span><strong>{round.label}</strong> · {round.concept}</span>
            <span className={`ed-mono radar-clock${left < 3 ? ' is-hot' : ''}`}>{left.toFixed(1)}s</span>
          </div>
          <div className="radar-bar"><div style={{ width: `${(left / (round.time_limit || 10)) * 100}%` }} /></div>

          <div className="radar-question">
            {result ? (
              <p>{highlightTriggers(round.text, result.triggers)}</p>
            ) : (
              <p>
                {round.text.split(/(\s+)/).map((tok, i) =>
                  /\S/.test(tok) ? (
                    <span
                      key={i}
                      className={`radar-tok${picked.includes(tok) ? ' is-picked' : ''}`}
                      onClick={() => toggleWord(tok)}
                    >
                      {tok}
                    </span>
                  ) : tok,
                )}
              </p>
            )}
            {!result && <small className="ed-muted">Tap 1–2 trigger words above, then press 1–4 for your opening move.</small>}
          </div>

          <div className="xray-opts">
            {round.options.map((opt, i) => (
              <button
                key={i}
                type="button"
                disabled={!!result}
                className={`xray-opt${result && i === round.correct_index ? ' is-correct' : ''}`}
                onClick={() => choose(i)}
              >
                <kbd>{i + 1}</kbd>
                <span>{opt}</span>
              </button>
            ))}
          </div>

          {result && (
            <div className="ed-section">
              <div className={`mui-callout ${result.correct ? 'mui-callout-ok' : 'mui-callout-warn'}`}>
                <strong>{result.correct ? `Nailed in ${result.seconds}s` : 'X-Ray revealed'}</strong> — Skeleton: <em>{result.skeleton}</em>. {result.why}
              </div>
              {result.siblings.length > 0 && (
                <div className="radar-siblings">
                  <span className="ed-kicker">Sibling problems with this exact skeleton</span>
                  {result.siblings.map((s) => (
                    <div key={s.q_id} className="radar-sib-item"><span>{s.label}</span> {s.snippet}…</div>
                  ))}
                </div>
              )}
              <div className="radar-footer">
                <span className="ed-muted">Session: {result.stats.total} spotted · {Math.round(result.stats.accuracy * 100)}% accuracy · avg {result.stats.avg_seconds}s</span>
                <button type="button" className="ed-primary" onClick={() => loadNext(seen)}>Next 10s Round <kbd>↵</kbd></button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
