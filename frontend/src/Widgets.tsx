import { useEffect, useRef, useState } from 'react'
import { Flame, Pause, Play, RotateCcw, Target } from 'lucide-react'
import type { Goal } from './types'
import { api } from './api'
import { T } from './copy'

/* ---------- Pomodoro: 25 on, 5 off ---------- */
function usePomodoro() {
  const [mode, setMode] = useState<'focus' | 'break'>('focus')
  const [left, setLeft] = useState(25 * 60)
  const [running, setRunning] = useState(false)
  const modeRef = useRef(mode)
  modeRef.current = mode
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setLeft((s) => s - 1), 1000)
    return () => clearInterval(t)
  }, [running])
  useEffect(() => {
    if (left > 0) return
    const next = modeRef.current === 'focus' ? 'break' : 'focus'
    setMode(next)
    setLeft(next === 'focus' ? 25 * 60 : 5 * 60)
    document.title = next === 'break' ? 'Break time' : 'Back to focus'
    setTimeout(() => { document.title = 'Tutor' }, 8000)
  }, [left])
  const total = mode === 'focus' ? 25 * 60 : 5 * 60
  const clock = `${String(Math.max(0, Math.floor(left / 60))).padStart(2, '0')}:${String(Math.max(0, left % 60)).padStart(2, '0')}`
  return { mode, left, total, running, clock, toggle: () => setRunning((r) => !r), reset: () => { setRunning(false); setMode('focus'); setLeft(25 * 60) } }
}

/** One quiet pill for the session: today's goal, the streak and the focus timer; tap for details. */
export function SessionPill({ goal, streak, onGoal }: { goal: Goal | null; streak: number; onGoal: () => void }) {
  const [open, setOpen] = useState(false)
  const pomo = usePomodoro()
  const g = goal?.goal
  const pct = g ? Math.round(g.progress * 100) : 0
  return (
    <div className="spill">
      <button className={`spbtn ${pomo.running ? 'timing' : ''}`} onClick={() => setOpen((v) => !v)} aria-expanded={open} title="Your session">
        {g && <span className="spring" style={{ '--p': `${pct * 3.6}deg` } as React.CSSProperties} />}
        <span>{pomo.running ? `${pomo.mode === 'focus' ? 'Focus' : 'Break'} ${pomo.clock}` : g ? (g.minutes_left === 0 ? 'Goal done' : `${g.minutes_left} min left`) : 'Session'}</span>
        {streak > 0 && <span className="spstreak"><Flame aria-hidden="true" size={13} />{streak}</span>}
      </button>
      {open && (
        <>
          <div className="spscrim" onClick={() => setOpen(false)} />
          <div className="sppop">
            {g ? (
              <>
                <b>Today’s goal</b><p className="muted small">{g.summary}</p>
                <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                <p className="small">{g.done.concepts}/{g.target.concepts} concepts · {g.done.cts}/{g.target.cts} CTS · {g.done.review}/{g.target.review} review</p>
              </>
            ) : <p className="muted small">No goal set for today.</p>}
            <button className="link" onClick={() => { setOpen(false); onGoal() }}>{g ? 'Change the goal on the desk' : 'Set one on the desk'}</button>
            <hr />
            <div className="pomo2">
              <span className="ring" style={{ '--p': `${(1 - pomo.left / pomo.total) * 360}deg` } as React.CSSProperties} />
              <span className="time">{pomo.clock}</span><span className="mode">{pomo.mode === 'focus' ? 'Focus' : 'Break'}</span>
              <button className="icon sm" onClick={pomo.toggle} aria-label={pomo.running ? 'Pause' : 'Start'}>{pomo.running ? <Pause aria-hidden="true" size={14} /> : <Play aria-hidden="true" size={14} />}</button>
              <button className="icon sm" onClick={pomo.reset} aria-label="Reset"><RotateCcw aria-hidden="true" size={13} /></button>
            </div>
            {streak > 0 && <p className="muted small"><Flame aria-hidden="true" size={12} /> {streak}-day streak. Study a little every day to keep it.</p>}
          </div>
        </>
      )}
    </div>
  )
}

import { goalTapFill } from './goaltap'

/* ---------- Daily goal ---------- */
export function GoalPanel({ docId, goal, onChange, example }: { docId: number | null; goal: Goal | null; onChange: (g: Goal) => void; example: string }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const g = goal?.goal
  const submit = async () => {
    if (!text.trim() || docId == null) return
    setBusy(true)
    setErr(null)
    try { onChange(await api.setGoal(docId, text.trim())); setText('') } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)
  return (
    <section className="goal">
      <div className="goalhead"><Target aria-hidden="true" size={16} /> <h2>Today’s goal</h2></div>
      {g ? (
        <>
          <p className="gsum">{g.summary}</p>
          <div className="bar"><i style={{ width: `${Math.round(g.progress * 100)}%` }} /></div>
          <div className="gstats">
            <span><b>{g.done.concepts}</b>/{g.target.concepts} concepts</span>
            <span><b>{g.done.cts}</b>/{g.target.cts} CTS</span>
            <span><b>{g.done.review}</b>/{g.target.review} review</span>
          </div>
          <p className="gleft">{g.minutes_left === 0 ? 'Goal complete.' : <>About <b>{hm(g.minutes_left)}</b> left at your pace.</>}</p>
        </>
      ) : <p className="muted">{T.goalPrompt}</p>}
      {!g && example ? (
        <button type="button" className="chip" title="Tap to fill"
          onClick={() => setText((t) => goalTapFill(t, example))}>{example}</button>
      ) : null}
      <div className="goalin">
        <input value={text} placeholder={g ? 'Change today’s goal' : example}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        <button className="btn" onClick={submit} disabled={busy || !text.trim()}>{busy ? 'Planning…' : g ? 'Update' : 'Set goal'}</button>
      </div>
      {err && <p className="err">{err}</p>}
    </section>
  )
}
