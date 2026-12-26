import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Flame, Lightbulb, Lock, Sigma, Timer } from 'lucide-react'
import { api } from './api'
import { Md } from './Md'
import { MathInput } from './Chat'
import { T } from './copy'

export type Expect = { question?: string; answer?: string }
type Verdict = 'right' | 'wrong' | 'nomatch' | 'unsure' | 'none'

type Saved = { pick: string | null; text: string; conf: string | null; verdict: Verdict; key: string | null; sec: number; beat: number | null }
/** Cards you already answered stay on screen (locked, with the verdict) while the teacher replies and after. */
export const answered = new Map<string, Saved>()

const OPT = /^\s*(?:[-*]\s*)?\(?([A-D])[).:]\s+(.+?)\s*$/

/** Pull "(A) ..." option lines out of the teacher's text, so they can be tiles instead. */
export function splitOptions(md: string): { rest: string; options: { k: string; text: string }[] } {
  const options: { k: string; text: string }[] = []
  const rest = md.split('\n').filter((l) => {
    const m = l.match(OPT)
    if (m && !options.some((o) => o.k === m[1])) { options.push({ k: m[1], text: m[2] }); return false }
    return true
  }).join('\n')
  return options.length >= 2 ? { rest, options } : { rest: md, options: [] }
}

const combo = {
  get: () => { try { return +(sessionStorage.getItem('combo') ?? 0) } catch { return 0 } },
  set: (n: number) => { try { sessionStorage.setItem('combo', String(n)) } catch { /* private mode */ } },
}
const ghostKey = (doc: number, concept: string) => `ghost:${doc}:${concept}`
const readGhost = (k: string) => { try { const v = localStorage.getItem(k); return v ? +v : null } catch { return null } }
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** The teacher's question as a game card: tap an option or type an answer, bet on it, beat your ghost time,
 *  get an instant verdict; the teacher then explains as usual. */
export function QuestionCard({ id, docId, concept, options, onAnswer, onHint }: {
  id: string; docId: number; concept: string; options: { k: string; text: string }[]
  onAnswer: (text: string, confidence: string | null) => void; onHint: () => void
}) {
  const mcq = options.length >= 2
  const saved = answered.get(id)
  const [pick, setPick] = useState<string | null>(saved?.pick ?? null)
  const [text, setText] = useState(saved?.text ?? '')
  const [why, setWhy] = useState('')
  const [conf, setConf] = useState<string | null>(saved?.conf ?? null)
  const [math, setMath] = useState(false)
  const [verdict, setVerdict] = useState<Verdict | null>(saved?.verdict ?? null)
  const [key, setKey] = useState<string | null>(saved?.key ?? null)
  const [sec, setSec] = useState(saved?.sec ?? 0)
  const [streak, setStreak] = useState(combo.get())
  const t0 = useRef(Date.now())
  const gk = ghostKey(docId, concept || 'any')
  const [ghost] = useState(() => readGhost(gk))
  const [beat, setBeat] = useState<number | null>(saved?.beat ?? null)
  useEffect(() => {
    if (verdict) return
    const t = setInterval(() => { if (!document.hidden) setSec((Date.now() - t0.current) / 1000) }, 1000)
    return () => clearInterval(t)
  }, [verdict])

  const ready = mcq ? !!pick : !!text.trim()
  const lock = async () => {
    if (!ready || verdict) return
    const took = (Date.now() - t0.current) / 1000
    const answer = mcq ? pick! : text.trim()
    const r = await api.check(docId, answer).catch(() => ({ verdict: 'unsure' as Verdict, key: undefined }))
    setVerdict(r.verdict); setKey(r.key ?? null); setSec(took)
    let b: number | null = null
    if (r.verdict === 'right') {
      const n = streak + 1; combo.set(n); setStreak(n)
      if (ghost == null || took < ghost) { try { localStorage.setItem(gk, String(Math.round(took))) } catch { /* ok */ } if (ghost != null) { b = Math.round(ghost - took); setBeat(b) } }
    } else if (r.verdict === 'wrong' || r.verdict === 'nomatch') { combo.set(0); setStreak(0) }
    answered.set(id, { pick, text: text.trim(), conf, verdict: r.verdict, key: r.key ?? null, sec: took, beat: b })
    const msg = mcq ? `(${pick}) ${options.find((o) => o.k === pick)?.text ?? ''}${why.trim() ? `\nMy reasoning: ${why.trim()}` : ''}` : text.trim()
    setTimeout(() => onAnswer(msg, conf), r.verdict === 'right' || r.verdict === 'wrong' ? 650 : 0)
  }
  useEffect(() => {
    if (verdict) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.closest?.('[contenteditable="true"],math-field')) return
      const k = e.key.toLowerCase()
      if (mcq) {
        const idx = 'abcd'.indexOf(k) >= 0 ? 'abcd'.indexOf(k) : '1234'.indexOf(k)
        if (idx >= 0 && options[idx]) { e.preventDefault(); setPick(options[idx].k); return }
      }
      if (k === 's') { e.preventDefault(); setConf((c) => (c === 'sure' ? null : 'sure')); return }
      if (k === 'f') { e.preventDefault(); setConf((c) => (c === 'unsure' ? null : 'unsure')); return }
      if (k === 'g') { e.preventDefault(); setConf((c) => (c === 'guess' ? null : 'guess')); return }
      if (k === 'h') { e.preventDefault(); onHint(); return }
      if (e.key === 'Enter' && ready) { e.preventDefault(); lock() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [verdict, mcq, options, ready, conf])
  const trap = verdict === 'wrong' && conf === 'sure'
  const bet = conf ? T.bets[conf] : null
  const pts = verdict === 'right' && bet ? `+${bet[0]}` : verdict === 'wrong' && bet ? `${bet[1]}` : null

  return (
    <motion.div className={`qcard ${verdict ?? ''} ${trap ? 'trap' : ''}`} initial={{ opacity: 0, y: 8 }} animate={verdict === 'wrong' ? { x: [0, -8, 8, -5, 5, 0], opacity: 1, y: 0 } : { opacity: 1, y: 0 }}
      transition={{ duration: verdict === 'wrong' ? 0.4 : 0.25 }}>
      <div className="qhead">
        <b>Your move</b>
        {streak > 1 && <span className="qcombo"><Flame aria-hidden="true" size={13} /> {streak} in a row</span>}
        <span className="qtime" title={ghost != null ? 'Your best time on this concept' : 'Time on this question'}>
          <Timer aria-hidden="true" size={13} /> {fmt(sec)}{ghost != null && <em> · ghost {fmt(ghost)}</em>}
        </span>
      </div>
      {ghost != null && !verdict && <span className="qrace"><i className="me" style={{ width: `${Math.min(100, (sec / Math.max(ghost, 1)) * 100)}%` }} /></span>}

      {mcq ? (
        <div className="qopts2">
          {options.map((o) => {
            const st = verdict && key ? (key.includes(o.k) ? 'key' : pick === o.k ? 'miss' : '') : pick === o.k ? 'on' : ''
            return (
              <button key={o.k} className={`qopt2 ${st}`} disabled={!!verdict} onClick={() => setPick(o.k)}>
                <span className="k">{o.k}</span><Md inline>{o.text}</Md>
              </button>
            )
          })}
        </div>
      ) : (
        <>
          {math && <MathInput onInsert={(l) => { setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}$${l}$`); setMath(false) }} onClose={() => setMath(false)} />}
          <div className="qin">
            <input value={text} disabled={!!verdict} placeholder="Your answer" autoFocus onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') lock() }} />
            <button className="icon" title="Type maths" aria-label="Type maths" disabled={!!verdict} onClick={() => setMath((m) => !m)}><Sigma aria-hidden="true" size={16} /></button>
          </div>
          {!verdict && text.includes('$') && <div className="mprev"><small>Preview:</small><Md inline>{text}</Md></div>}
        </>
      )}
      {mcq && !verdict && (
        <textarea className="qwhy" rows={2} value={why} placeholder="Explain your thinking (optional): how you got it, or how you ruled the others out"
          onChange={(e) => setWhy(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && pick) { e.preventDefault(); lock() } }} />
      )}

      {!verdict ? (
        <div className="qfoot">
          <div className="qbets">
            <span>{T.betLabel}</span>
            {Object.entries(T.bets).map(([k, [w, l]]) => (
              <button key={k} className={conf === k ? 'on' : ''} onClick={() => setConf(conf === k ? null : k)} title={`${T.sure[k]}: +${w} if right, ${l} if wrong`}>
                <kbd className="qkey">{k === 'sure' ? 'S' : k === 'unsure' ? 'F' : 'G'}</kbd> {T.sure[k]} <small>+{w}/{l}</small>
              </button>
            ))}
          </div>
          <div className="qacts">
            <button className="btn" onClick={onHint} title="Shortcut: H"><Lightbulb aria-hidden="true" size={14} /> Hint <kbd className="qkey">H</kbd></button>
            <button className="btn primary" disabled={!ready} onClick={lock}><Lock aria-hidden="true" size={14} /> Submit</button>
          </div>
        </div>
      ) : (
        <AnimatePresence>
          <motion.div className="qverdict" initial={{ opacity: 0, y: 6, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
            {verdict === 'right' ? <b className="ok">Correct!</b> : verdict === 'wrong' ? <b className="bad">Not this one{key ? `: it's ${key}` : ''}</b>
              : verdict === 'nomatch' ? <b className="warn">That doesn't match my key. Your teacher is checking your working.</b>
                : <b>Locked in. Your teacher is checking it.</b>}
            {pts && <motion.span className={`qpts ${verdict}`} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}>{pts}</motion.span>}
            {beat != null && beat > 0 && <span className="qbeat">Beat your ghost by {beat}s</span>}
            {ghost == null && verdict === 'right' && <span className="muted small">Time set: {fmt(sec)}. Beat it next time.</span>}
          </motion.div>
        </AnimatePresence>
      )}
    </motion.div>
  )
}
