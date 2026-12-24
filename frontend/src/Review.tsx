import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Lightbulb, Repeat, Sigma, SkipForward, X } from 'lucide-react'
import { api, type ReviewCard, type ReviewResult } from './api'
import { Md } from './Md'
import { MathInput } from './Chat'
import { T } from './copy'

const RATING: Record<string, string> = { again: 'Coming back soon', hard: 'Hard: back a little sooner', good: 'Good', easy: 'Easy' }
const days = (d: number | null) => (d != null && d >= 1 ? `${Math.round(d)} day${Math.round(d) === 1 ? '' : 's'}` : 'under a day')

/** Spaced review: one fresh question per due idea, mixed across chapters; FSRS decides when each comes back. */
export function Review({ onExit, onDiscuss }: { onExit: () => void; onDiscuss: (docId: number, text: string) => void }) {
  const [card, setCard] = useState<ReviewCard | null>(null)
  const [res, setRes] = useState<ReviewResult | null>(null)
  const [answer, setAnswer] = useState('')
  const [hint, setHint] = useState(false)
  const [busy, setBusy] = useState<'next' | 'check' | null>('next')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(0)
  const [conf, setConf] = useState<string | null>(null)
  const [math, setMath] = useState(false)
  const [log, setLog] = useState<{ name: string; correct: boolean; days: number | null }[]>([])
  const started = useRef(Date.now())
  const skip = useRef<number[]>([])
  const box = useRef<HTMLTextAreaElement>(null)

  const next = useCallback(async (lastDoc: number | null) => {
    setBusy('next'); setErr(null); setRes(null); setAnswer(''); setHint(false); setConf(null); setMath(false)
    try {
      const c = await api.reviewNext(lastDoc, skip.current)
      setCard(c); started.current = Date.now()
      setTimeout(() => box.current?.focus(), 0)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }, [])
  const opened = useRef(false)
  useEffect(() => { if (!opened.current) { opened.current = true; next(null) } }, [next])  // once, even in dev double-mount

  const check = async (gaveUp = false) => {
    if (!card || card.done || busy) return
    setBusy('check'); setErr(null)
    try {
      const r = await api.reviewAnswer(card.id, { answer, hinted: hint, seconds: (Date.now() - started.current) / 1000, gave_up: gaveUp, confidence: conf })
      setRes(r); setDone((d) => d + 1)
      setLog((l) => [...l, { name: r.idea?.name ?? card.idea ?? card.concept ?? 'Saved card', correct: r.correct, days: r.days }])
    } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  useEffect(() => {  // Enter moves on from a result
    if (!res) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' && card && !card.done) { e.preventDefault(); next(card.doc_id) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [res, card, next])

  if (card?.done) return (
    <div className="review"><div className="rv-done">
      <Repeat size={28} />
      <h2>{done ? `All caught up: ${done} reviewed` : 'Nothing due right now'}</h2>
      {log.length > 0 && <ul className="rv-log">{log.map((l, i) => (
        <li key={i} className={l.correct ? 'ok' : 'bad'}>{l.correct ? <Check size={14} /> : <X size={14} />}<b>{l.name}</b>
          <span className="muted">{l.correct ? `stronger · back in ${days(l.days)}` : 'coming back soon'}</span></li>))}</ul>}
      <p className="muted">Each idea comes back just before you would forget it.</p>
      <button className="btn primary" onClick={onExit}>Back to the desk</button>
    </div></div>
  )
  const total = card && !card.done ? done + card.remaining : 0
  return (
    <div className="review">
      <header className="rv-head">
        <h2><Repeat size={18} /> Review</h2>
        <span className="rv-prog">
          {total > 0 && <span className="spring" style={{ '--p': `${(done / total) * 360}deg` } as React.CSSProperties} />}
          <span className="muted">{done ? `${done} done · ` : ''}{card && !card.done ? `${card.remaining} due` : ''}</span>
        </span>
        <a className="btn" href="/api/anki/export" download title="Take your cards into Anki">{T.exportDeck}</a>
      </header>
      {err && <p className="note">{err} <button className="link" onClick={() => (res || !card ? next(card && !card.done ? card.doc_id : null) : check())}>Try again</button></p>}
      {busy === 'next' && !card && <div className="rv-card skeleton"><p className="muted">Writing you a fresh question…</p></div>}
      {card && !card.done && (
        <div className={`rv-card ${busy === 'next' ? 'dim' : ''}`}>
          <div className="rv-tags"><span>{card.chapter}</span>{card.idea && <span className="idea">{card.idea}</span>}</div>
          <div className="rv-q"><Md>{card.question}</Md></div>
          {hint && !res && <div className="rv-hint"><Lightbulb size={14} /><Md inline>{card.hint}</Md></div>}
          {!res ? (
            <>
              {math && <MathInput onInsert={(latex) => { setAnswer((a) => `${a}${a && !a.endsWith(' ') ? ' ' : ''}$${latex}$`); setMath(false); box.current?.focus() }} onClose={() => setMath(false)} />}
              <textarea ref={box} value={answer} onChange={(e) => setAnswer(e.target.value)} rows={2} placeholder="Your answer (Enter to check)"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check() } }} disabled={!!busy} />
              {answer.includes("$") && <div className="mprev"><small>Preview:</small><Md inline>{answer}</Md></div>}
              <div className="sure">
                <span>{T.sureLabel}</span>
                {Object.entries(T.sure).map(([k, label]) => <button key={k} className={conf === k ? 'on' : ''} onClick={() => setConf(conf === k ? null : k)}>{label}</button>)}
              </div>
              <div className="rv-actions">
                <button className="btn primary" onClick={() => check()} disabled={!!busy || !answer.trim()}>{busy === 'check' ? 'Checking…' : 'Check'}</button>
                <button className="btn" title="Type maths" aria-label="Type maths" onClick={() => setMath((m) => !m)} disabled={!!busy}><Sigma size={14} /></button>
                {!hint && <button className="btn" onClick={() => setHint(true)} disabled={!!busy}><Lightbulb size={14} /> Hint</button>}
                <button className="btn" onClick={() => check(true)} disabled={!!busy}>I don't remember</button>
                <button className="btn" title="Skip for now" aria-label="Skip for now" onClick={() => { skip.current.push(card.id); next(card.doc_id) }} disabled={!!busy}><SkipForward size={14} /></button>
              </div>
            </>
          ) : (
            <div className={`rv-res ${res.correct ? 'ok' : 'bad'}`}>
              <p className="rv-verdict">{res.correct ? <Check size={16} /> : <X size={16} />}<b>{res.correct ? 'Right' : 'Not quite'}</b>
                <span className="muted">{RATING[res.rating]} · back in {days(res.days)}</span></p>
              {res.feedback && <Md>{res.feedback}</Md>}
              {res.idea && <div className="rv-idea"><small>The idea behind it</small><b>{res.idea.name}</b><Md inline>{res.idea.statement}</Md></div>}
              <div className="rv-sol"><b>Answer:</b> <Md inline>{res.answer}</Md>{res.verified && <span className="rv-ver" title="This answer key was checked with SymPy"><Check size={12} /> SymPy-checked</span>}<Md>{res.solution}</Md></div>
              <div className="rv-actions">
                <button className="btn primary" onClick={() => next(card.doc_id)} disabled={!!busy}>{busy === 'next' ? 'Loading…' : 'Next'}</button>
                {!res.correct && <button className="btn" onClick={() => onDiscuss(card.doc_id, `Can you reteach this? I got a review question wrong: ${card.question}`)}>Ask the teacher</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
