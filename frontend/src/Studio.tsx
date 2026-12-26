import { Suspense, lazy, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpenCheck, Brain, ChevronLeft, ChevronRight, Layers, ListChecks, Network, RotateCcw, Sigma, Wand2, X } from 'lucide-react'
import { Md } from './Md'
const MarkMap = lazy(() => import('./MindMapView').then((m) => ({ default: m.MarkMap })))

/* ---------- confetti: a tiny canvas burst, no library ---------- */
export function confetti(x = window.innerWidth / 2, y = window.innerHeight / 2) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const c = document.createElement('canvas')
  c.className = 'confetti'
  c.width = innerWidth * devicePixelRatio
  c.height = innerHeight * devicePixelRatio
  document.body.appendChild(c)
  const ctx = c.getContext('2d')!
  ctx.scale(devicePixelRatio, devicePixelRatio)
  const colors = ['#2f7d4f', '#6a9d59', '#b9d6a8', '#d9c48a']
  const parts = Array.from({ length: 34 }, () => {
    const a = Math.random() * Math.PI * 2
    const v = 2.5 + Math.random() * 4.5
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, r: 3 + Math.random() * 4, c: colors[(Math.random() * colors.length) | 0], rot: Math.random() * 6, life: 0 }
  })
  let f = 0
  const tick = () => {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    for (const p of parts) {
      p.vy += 0.25; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += 0.2; p.life++
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.max(0, 1 - p.life / 90)
      ctx.fillStyle = p.c; ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore()
    }
    if (++f < 95) requestAnimationFrame(tick); else c.remove()
  }
  requestAnimationFrame(tick)
}

/* ---------- Studio launcher ---------- */
export const STUDIO_TILES = [
  { kind: 'guide', label: 'Study guide', hint: 'The chapter, written out', icon: BookOpenCheck, hue: 'var(--hue-guide)' },
  { kind: 'formula', label: 'Formula sheet', hint: 'Every formula in one place', icon: Sigma, hue: 'var(--hue-formula)' },
  { kind: 'mindmap', label: 'Mind map', hint: 'How the ideas connect', icon: Network, hue: 'var(--hue-mindmap)' },
  { kind: 'flashcards', label: 'Flashcards', hint: 'Facts to memorise', icon: Layers, hue: 'var(--hue-cards)' },
  { kind: 'quiz', label: 'Quiz', hint: 'Check yourself, from easy to JEE', icon: ListChecks, hue: 'var(--hue-quiz)' },
] as const

export function StudioPanel({ items, making, onMake, onOpen }: {
  items: { id: number; title: string; kind?: string }[]
  making: string[]
  onMake: (kind: string, request?: string) => void
  onOpen: (id: number) => void
}) {
  const [ask, setAsk] = useState('')
  const iconFor = (kind?: string) => STUDIO_TILES.find((t) => t.kind === kind) ?? { icon: Wand2, hue: 'var(--hue-other)' }
  return (
    <div className="studio">
      <header className="studiohead">
        <h2>Studio</h2>
        <p>Turn this chapter's sources into something to read, revise or test yourself with.</p>
      </header>
      <div className="tiles">
        {STUDIO_TILES.map((t, i) => {
          const busy = making.includes(t.kind)
          const wide = i === STUDIO_TILES.length - 1 && STUDIO_TILES.length % 2 === 1
          return (
            <motion.button key={t.kind} className={`tile ${busy ? 'busy' : ''} ${wide ? 'wide' : ''}`} style={{ '--h': t.hue } as React.CSSProperties}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.25 }}
              whileTap={{ scale: 0.97 }} disabled={busy} onClick={() => onMake(t.kind)}>
              <t.icon size={16} />
              <span className="tt">
                <b>{busy ? 'Making…' : t.label}</b>
                <small>{busy ? 'This takes a moment' : t.hint}</small>
              </span>
              {!busy && <ChevronRight aria-hidden="true" size={14} className="chev" />}
              {busy && <i className="shimmer" />}
            </motion.button>
          )
        })}
      </div>
      <form className="makeany" onSubmit={(e) => { e.preventDefault(); if (ask.trim()) { onMake('custom', ask.trim()); setAsk('') } }}>
        <Wand2 aria-hidden="true" size={15} />
        <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Make me anything, e.g. “one-page cheat sheet for CTS 1”" />
      </form>
      {making.includes('custom') && <p className="making"><i className="shimmer" />Making what you asked for…</p>}
      {items.length > 0 && <div className="madehead"><span>Made for you</span><b>{items.length}</b></div>}
      <div className="made">
        {items.map((x) => {
          const ic = iconFor(x.kind)
          return (
            <button key={x.id} className="madeitem" onClick={() => onOpen(x.id)}>
              <span className="mi" style={{ background: ic.hue }}><ic.icon size={14} /></span>
              <span className="t">{x.title}</span>
              <ChevronRight aria-hidden="true" size={14} className="chev" />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Flashcards: flip, then sort into "knew it" / "again" ---------- */
export function Flashcards({ cards, onClose, title }: { cards: { front: string; back: string }[]; onClose: () => void; title: string }) {
  const [i, setI] = useState(0)
  const [flip, setFlip] = useState(false)
  const [known, setKnown] = useState<Set<number>>(new Set())
  const card = cards[i]
  const go = (d: number) => { setFlip(false); setI((v) => (v + d + cards.length) % cards.length) }
  const mark = (k: boolean) => {
    const n = new Set(known)
    if (k) n.add(i); else n.delete(i)
    setKnown(n)
    if (k && n.size === cards.length) confetti()
    go(1)
  }
  return (
    <div className="artifact">
      <ArtHead title={title} onClose={onClose} sub={`${known.size} of ${cards.length} known`} />
      <div className="fcwrap">
        <div className="fcbar"><i style={{ width: `${(known.size / cards.length) * 100}%` }} /></div>
        <AnimatePresence mode="wait">
          <motion.button key={i} className={`fc ${flip ? 'flip' : ''}`} onClick={() => setFlip((f) => !f)}
            initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.2 }}>
            <span className="face front"><small>Card {i + 1}</small><Md>{card.front}</Md><em>Tap to flip</em></span>
            <span className="face back"><small>Answer</small><Md>{card.back}</Md></span>
          </motion.button>
        </AnimatePresence>
        <div className="fcnav">
          <button className="icon" onClick={() => go(-1)} aria-label="Previous"><ChevronLeft aria-hidden="true" size={18} /></button>
          <button className="btn again" onClick={() => mark(false)}>Again</button>
          <button className="btn knew" onClick={() => mark(true)}>Knew it</button>
          <button className="icon" onClick={() => go(1)} aria-label="Next"><ChevronRight aria-hidden="true" size={18} /></button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Quiz ---------- */
export function Quiz({ questions, onClose, title }: { questions: { q: string; options: string[]; answer: number; explain: string }[]; onClose: () => void; title: string }) {
  const [i, setI] = useState(0)
  const [pick, setPick] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const done = i >= questions.length
  const q = questions[i]
  const choose = (k: number, e: React.MouseEvent) => {
    if (pick !== null) return
    setPick(k)
    if (k === q.answer) { setScore((s) => s + 1); confetti(e.clientX, e.clientY) }
  }
  return (
    <div className="artifact">
      <ArtHead title={title} onClose={onClose} sub={done ? 'Finished' : `Question ${i + 1} of ${questions.length} · ${score} right`} />
      <div className="quiz">
        {done ? (
          <motion.div className="qdone" initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <Brain aria-hidden="true" size={34} />
            <h2>{score} / {questions.length}</h2>
            <p>{score === questions.length ? 'Perfect run.' : score >= questions.length * 0.7 ? 'Strong. Review the ones you missed.' : 'Good practice. Ask your teacher about the misses.'}</p>
            <button className="btn" onClick={() => { setI(0); setPick(null); setScore(0) }}><RotateCcw aria-hidden="true" size={14} /> Try again</button>
          </motion.div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>
              <Md>{q.q}</Md>
              <div className="qopts">
                {q.options.map((o, k) => (
                  <motion.button key={k} className={`qopt ${pick === null ? '' : k === q.answer ? 'right' : pick === k ? 'wrong' : 'dim'}`}
                    animate={pick === k && k !== q.answer ? { x: [0, -6, 6, -4, 4, 0] } : {}} transition={{ duration: 0.35 }}
                    onClick={(e) => choose(k, e)}>
                    <span className="k">{'ABCD'[k]}</span><Md inline>{o}</Md>
                  </motion.button>
                ))}
              </div>
              {pick !== null && (
                <motion.div className="qexp" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <Md>{q.explain}</Md>
                  <button className="btn primary" onClick={() => { setI(i + 1); setPick(null) }}>{i + 1 < questions.length ? 'Next question' : 'See score'}</button>
                </motion.div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  )
}

/* ---------- Mind map: an animated, collapsible tree ---------- */
type Node = { label: string; note?: string; children?: Node[] }
export function MindMap({ root, onClose, title }: { root: Node; onClose: () => void; title: string }) {
  return (
    <div className="artifact">
      <ArtHead title={title} onClose={onClose} sub="Drag to pan, scroll to zoom, click a node to fold it" />
      <div className="mmap"><Suspense fallback={<p className="muted small">Loading mind map…</p>}><MarkMap root={root} /></Suspense></div>
    </div>
  )
}
function ArtHead({ title, sub, onClose }: { title: string; sub: string; onClose: () => void }) {
  return (
    <div className="panehead art">
      <div><h3>{title}</h3><small>{sub}</small></div>
      <button className="icon" onClick={onClose} aria-label="Close"><X aria-hidden="true" size={16} /></button>
    </div>
  )
}
