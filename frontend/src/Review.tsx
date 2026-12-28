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
  const [selfRate, setSelfRate] = useState<string | null>(null)
  const [answer, setAnswer] = useState('')
  const [hint, setHint] = useState(false)
  const [busy, setBusy] = useState<'next' | 'check' | null>('next')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(0)
  const [conf, setConf] = useState<string | null>(null)
  const [autopsyLogged, setAutopsyLogged] = useState<string | null>(null)
  const [cbmInfo, setCbmInfo] = useState<{ actual_marks: number; quarantined: boolean; brier: number } | null>(null)
  const [rpktSteps, setRpktSteps] = useState<{ level: string; node: string; prompt: string }[] | null>(null)
  const [rpktIdx, setRpktIdx] = useState(0)
  const [rpktRoot, setRpktRoot] = useState<string | null>(null)
  const [fireInfo, setFireInfo] = useState<{ count: number; cards: number; dir: string } | null>(null)
  const [math, setMath] = useState(false)
  const [log, setLog] = useState<{ name: string; correct: boolean; days: number | null }[]>([])
  const started = useRef(0)
  const skip = useRef<number[]>([])
  const box = useRef<HTMLTextAreaElement>(null)

  const next = useCallback(async (lastDoc: number | null) => {
    setBusy('next'); setErr(null); setRes(null); setAnswer(''); setHint(false); setConf(null); setAutopsyLogged(null); setSelfRate(null); setCbmInfo(null); setRpktSteps(null); setRpktIdx(0); setRpktRoot(null); setFireInfo(null); setMath(false)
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
      const tier = conf === 'sure' ? 3 : conf === 'guess' ? 1 : 2
      void api.neuroCbmLog({
        item_id: String(card.id), certainty_tier: tier, correct: r.correct,
        doc_id: card.doc_id, chapter: card.chapter, concept: card.idea || card.concept || '',
        prompt: card.question.slice(0, 200), rt_ms: Math.max(0, Date.now() - started.current),
      }).then((c) => setCbmInfo(c)).catch(() => {})
      if (card.idea) {
        void api.fireTrickle(card.doc_id, card.idea, r.correct)
          .then((f) => { if (f.propagated.length > 0) setFireInfo({ count: f.propagated.length, cards: f.updated_review_cards, dir: f.direction }) })
          .catch(() => {})
      }
      setLog((l) => [...l, { name: r.idea?.name ?? card.idea ?? card.concept ?? 'Saved card', correct: r.correct, days: r.days }])
    } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const doRate = (rating: 'again' | 'hard' | 'easy') => {
    if (!card || card.done || selfRate) return
    setSelfRate('…')
    api.reviewRate(card.id, rating).then((d) => setSelfRate(`back in ${days(d.days)}`)).catch(() => setSelfRate(null))
  }
  useEffect(() => {  // Enter moves on from a result; 1-4 logs Autopsy on a missed review card
    if (!res || !card || card.done) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA' || (e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Enter') { e.preventDefault(); next(card.doc_id); return }
      if (res.correct && !selfRate && e.key.length === 1) {
        const rk = ({ a: 'again', h: 'hard', e: 'easy' } as Record<string, 'again' | 'hard' | 'easy'>)[e.key.toLowerCase()]
        if (rk) { e.preventDefault(); doRate(rk); return }
      }
      if (!res.correct && !autopsyLogged) {
        const map: Record<string, ['misread' | 'algebra' | 'guess' | 'concept', string]> = {
          '1': ['misread', 'Misread'], '2': ['algebra', 'Algebra'], '3': ['guess', 'Guess'], '4': ['concept', 'Concept'],
        }
        const hit = map[e.key]
        if (hit) {
          setAutopsyLogged(hit[1])
          void api.logAutopsy({ doc_id: card.doc_id, concept: card.idea || card.chapter, mode: hit[0], note: card.question.slice(0, 120), marks_lost: 5 }).catch(() => {})
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [res, card, next, autopsyLogged, selfRate])

  if (card?.done) return (
    <div className="review"><div className="rv-done">
      <Repeat aria-hidden="true" size={28} />
      <h2>{done ? `All caught up: ${done} reviewed` : 'Nothing due right now'}</h2>
      {log.length > 0 && <ul className="rv-log">{log.map((l, i) => (
        <li key={i} className={l.correct ? 'ok' : 'bad'}>{l.correct ? <Check aria-hidden="true" size={14} /> : <X aria-hidden="true" size={14} />}<b>{l.name}</b>
          <span className="muted">{l.correct ? `stronger · back in ${days(l.days)}` : 'coming back soon'}</span></li>))}</ul>}
      <p className="muted">Each idea comes back just before you would forget it.</p>
      <button className="btn primary" onClick={onExit}>Back to the desk</button>
    </div></div>
  )

  const total = card && !card.done ? done + card.remaining : 0
  return (
    <div className="review">
      <header className="rv-head">
        <h2><Repeat aria-hidden="true" size={18} /> Review</h2>
        <span className="rv-prog">
          {total > 0 && <span className="spring" style={{ '--p': `${(done / total) * 360}deg` } as React.CSSProperties} />}
          <span className="muted">{done ? `${done} done · ` : ''}{card && !card.done ? `${card.remaining} due` : ''}</span>
        </span>
        <a className="btn" href="/api/anki/export" download title="Take your cards into Anki">{T.exportDeck}</a>
      </header>
      {err && <p className="note">{err} <button className="link" onClick={() => (res || !card ? next(card && !card.done ? card.doc_id : null) : check())}>Try again</button></p>}
      {busy === 'next' && !card && <div className="rv-card skeleton"><p className="muted">Writing you a fresh question…</p></div>}
      {card && !card.done && (
        <div data-testid="review-card" className={`rv-card ${busy === 'next' ? 'dim' : ''}`}>
          <div className="rv-tags"><span>{card.chapter}</span>{card.idea && <span className="idea">{card.idea}</span>}</div>
          <div className="rv-q"><Md>{card.question}</Md></div>
          {hint && !res && <div className="rv-hint"><Lightbulb aria-hidden="true" size={14} /><Md inline>{card.hint}</Md></div>}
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
                <button className="btn" title="Type maths" aria-label="Type maths" onClick={() => setMath((m) => !m)} disabled={!!busy}><Sigma aria-hidden="true" size={14} /></button>
                {!hint && <button className="btn" onClick={() => setHint(true)} disabled={!!busy}><Lightbulb aria-hidden="true" size={14} /> Hint</button>}
                <button className="btn" onClick={() => check(true)} disabled={!!busy}>I don't remember</button>
                <button className="btn" title="Skip for now" aria-label="Skip for now" onClick={() => { skip.current.push(card.id); next(card.doc_id) }} disabled={!!busy}><SkipForward aria-hidden="true" size={14} /></button>
              </div>
            </>
          ) : (
            <div className={`rv-res ${res.correct ? 'ok' : 'bad'}`}>
              <p className="rv-verdict">{res.correct ? <Check aria-hidden="true" size={16} /> : <X aria-hidden="true" size={16} />}<b>{res.correct ? 'Right' : 'Not quite'}</b>
                <span className="muted">{RATING[res.rating]} · back in {days(res.days)}</span></p>
              {res.correct && (selfRate
                ? <p className="muted" style={{ fontSize: 12 }}>Rescheduled: {selfRate}</p>
                : (
                  <div className="rv-autopsy">
                    <span className="ed-kicker">How was it really?</span>
                    <div className="rv-autopsy-row">
                      {([['again', 'a', 'I was guessing'], ['hard', 'h', 'Rough recall'], ['easy', 'e', 'Too easy']] as const).map(([rating, k, lbl]) => (
                        <button key={rating} type="button" className="ed-ghost" onClick={() => doRate(rating)}>
                          <kbd>{k}</kbd> {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              {res.feedback && <Md>{res.feedback}</Md>}
              {res.idea && <div className="rv-idea"><small>The idea behind it</small><b>{res.idea.name}</b><Md inline>{res.idea.statement}</Md></div>}
              <div className="rv-sol"><b>Answer:</b> <Md inline>{res.answer}</Md>{res.verified && <span className="rv-ver" title="This answer key was checked with SymPy"><Check aria-hidden="true" size={12} /> SymPy-checked</span>}<Md>{res.solution}</Md></div>
              {cbmInfo && (
                <div className={`ns-diff-bar ${cbmInfo.quarantined ? 'is-bad' : ''}`} style={{ marginBottom: 8 }}>
                  <strong>JEE +4/−2: {cbmInfo.actual_marks > 0 ? `+${cbmInfo.actual_marks}` : cbmInfo.actual_marks}</strong> · Brier {cbmInfo.brier.toFixed(2)}
                  {cbmInfo.quarantined && <span> · <b>Quarantined (Day +2 & Day +7 isomorphic retest scheduled)</b></span>}
                </div>
              )}
              {!res.correct && (
                <div className="rv-autopsy">
                  <span className="ed-kicker">{autopsyLogged ? `Logged to Pre-Flight (${autopsyLogged})` : 'Log why (−5 marks)'}</span>
                  {!autopsyLogged && (
                    <div className="rv-autopsy-row">
                      {([['misread', '1', 'Misread'], ['algebra', '2', 'Algebra'], ['guess', '3', 'Guess'], ['concept', '4', 'Concept']] as const).map(([mode, k, lbl]) => (
                        <button key={mode} type="button" className="ed-ghost" onClick={() => {
                          setAutopsyLogged(lbl)
                          void api.logAutopsy({ doc_id: card.doc_id, concept: card.idea || card.chapter, mode, note: card.question.slice(0, 120), marks_lost: 5 }).catch(() => {})
                        }}>
                          <kbd>{k}</kbd> {lbl}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {rpktSteps && !rpktRoot && rpktSteps[rpktIdx] && (
                <div className="ns-diff-bar" style={{ marginTop: 8 }}>
                  <strong>RPKT {rpktSteps[rpktIdx].level}:</strong> {rpktSteps[rpktIdx].prompt}
                  <button type="button" className="ns-btn" onClick={() => {
                    if (rpktIdx + 1 < rpktSteps.length) setRpktIdx(rpktIdx + 1)
                    else setRpktRoot('Foundation solid — error was execution/algebra.')
                  }}>Yes (Know it)</button>
                  <button type="button" className="ns-btn ns-btn-primary" onClick={() => setRpktRoot(`Root gap found at ${rpktSteps[rpktIdx].level}: ${rpktSteps[rpktIdx].node}`)}>No (Gap here)</button>
                </div>
              )}
              {fireInfo && (
                <div className="ns-diff-bar is-ok" style={{ marginBottom: 8 }}>
                  <strong>FIRe {fireInfo.dir === 'downward_credit' ? 'Domino Credit' : 'Upward Penalty'}:</strong> propagated across {fireInfo.count} prerequisite node(s){fireInfo.cards > 0 ? ` · ${fireInfo.cards} FSRS card(s) updated` : ''}.
                </div>
              )}
              {rpktRoot && (
                <div className="ns-diff-bar is-bad" style={{ marginTop: 8 }}>
                  <strong>{rpktRoot}</strong>
                  <button type="button" className="ns-btn ns-btn-primary" onClick={() => onDiscuss(card.doc_id, `RPKT root-cause patch: I failed "${card.idea || card.chapter}" and traced the root gap to: ${rpktRoot}. Build a focused 3-minute interactive Stage lab to patch this exact prerequisite.`)}>
                    Patch Root in Stage
                  </button>
                </div>
              )}
              <div className="rv-actions">
                <button className="btn primary" onClick={() => next(card.doc_id)} disabled={!!busy}>{busy === 'next' ? 'Loading…' : 'Next'}</button>
                {!res.correct && !rpktSteps && <button className="btn" data-testid="review-rpkt-btn" onClick={() => void api.rpktProbe(card.doc_id, card.idea || card.chapter).then((d) => setRpktSteps(d.steps)).catch(() => {})}>Trace Root (RPKT)</button>}
                {!res.correct && <button className="btn" onClick={() => onDiscuss(card.doc_id, `Can you reteach this? I got a review question wrong: ${card.question}`)}>Ask the teacher</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
