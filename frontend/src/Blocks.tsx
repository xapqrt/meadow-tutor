import { Suspense, lazy, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BadgeCheck, CircleHelp, Eye, ImageOff, Maximize2, X } from 'lucide-react'
import type { Block } from './types'
import { Md } from './Md'
import { Tex } from './Tex'
const Diagram = lazy(() => import('./Diagram').then((m) => ({ default: m.Diagram })))

// options often arrive as bare LaTeX (\pm(3+2i)); wrap them so KaTeX renders them
const mathify = (t: string) => (!t.includes('$') && /\\[a-zA-Z]+|[\^_]/.test(t) ? `$${t}$` : t)

export function BlockView({ b, active, onPick, answered, tag }: {
  tag?: string
  b: Block
  active: boolean
  onPick: (text: string) => void
  answered: boolean
}) {
  return (
    <section className={`block b-${b.type}`}>
      {b.type === 'explain' && <Md>{b.text ?? ''}</Md>}

      {b.type === 'equation' && (
        <div className="eq">
          {b.latex && <span className="mark"><Tex display>{b.latex}</Tex></span>}
          {b.text && <p className="cap"><Md inline>{b.text}</Md></p>}
        </div>
      )}

      {b.type === 'diagram' && b.diagram && (
        <>
          {b.title && <h4 className="dtitle"><Md inline>{b.title}</Md></h4>}
          <Suspense fallback={<div className="muted small">Loading diagram…</div>}><Diagram d={b.diagram} /></Suspense>
        </>
      )}

      {b.type === 'worked_example' && <Worked b={b} />}
      {b.type === 'predict' && <Predict b={b} />}
      {b.type === 'check' && <Check b={b} tag={tag} active={active} answered={answered} onPick={onPick} />}

      {b.type === 'recap' && <div className="recap"><Md inline>{b.text ?? ''}</Md></div>}
    </section>
  )
}

function Worked({ b }: { b: Block }) {
  const steps = b.steps ?? []
  const [n, setN] = useState(1)
  return (
    <div className="worked">
      <div className="label">Worked example</div>
      {b.title && <h4><Md inline>{b.title}</Md></h4>}
      {b.text && <Md>{b.text}</Md>}
      <ol>
        <AnimatePresence initial={false}>
          {steps.slice(0, n).map((s, k) => (
            <motion.li key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}>
              <span className="n">{k + 1}</span>
              <div>
                <Md inline>{s.say}</Md>
                {s.latex && <Tex display>{s.latex}</Tex>}
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      {steps.length > 1 && (
        n < steps.length
          ? <button className="btn" onClick={() => setN(n + 1)}>Next step <span className="muted">{n}/{steps.length}</span></button>
          : <button className="btn quiet" onClick={() => setN(1)}>Replay</button>
      )}
    </div>
  )
}

function Predict({ b }: { b: Block }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="predict">
      <div className="label"><CircleHelp aria-hidden="true" size={14} /> Guess first</div>
      <Md>{b.question ?? b.text ?? ''}</Md>
      {!open ? (
        <button className="btn" onClick={() => setOpen(true)}><Eye aria-hidden="true" size={15} /> Reveal</button>
      ) : (
        <motion.div className="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
          {b.answer && <p><b>Answer:</b> <Md inline>{b.answer}</Md></p>}
          {b.solution && <Md>{b.solution}</Md>}
        </motion.div>
      )}
    </div>
  )
}

export function Verified({ v }: { v?: boolean | null }) {
  if (v === true) return <span className="vbadge ok" title="Answer re-computed with SymPy"><BadgeCheck aria-hidden="true" size={13} /> Checked with SymPy</span>
  if (v === false) return <span className="vbadge bad" title="SymPy disagreed with the model's answer">Answer not verified</span>
  return null
}

function Check({ b, tag, active, answered, onPick }: { tag?: string; b: Block; active: boolean; answered: boolean; onPick: (t: string) => void }) {
  const [zoom, setZoom] = useState(false)
  return (
    <div className={`check ${active ? 'active' : ''} ${answered ? 'done' : ''}`}>
      <div className="label">
        {tag ?? (b.label ? `CTS ${b.label}` : 'Your turn')}{b.image ? ` · page ${b.image.page}` : ''}
        <Verified v={b.verified} />
      </div>
      {b.image && (
        <button className="qimg" onClick={() => setZoom(true)} aria-label="Enlarge question page">
          <img src={`/api/doc/${b.image.doc_id}/page/${b.image.page}/image`} alt={`CTS page ${b.image.page}`} loading="lazy"
            onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />
          <span className="zoom"><Maximize2 aria-hidden="true" size={14} /></span>
        </button>
      )}
      {!b.image && <Md>{b.question ?? ''}</Md>}
      {b.image && <details className="typed"><summary>Question as text</summary><Md>{b.question ?? ''}</Md></details>}
      {b.format === 'mcq' && b.options && (
        <div className="opts">
          {b.options.map((o, k) => (
            <button key={k} className="opt" disabled={answered} onClick={() => onPick('ABCD'[k])}>
              <span className="k">{'ABCD'[k]}</span>
              <Md inline>{mathify(o.replace(/^[A-D][).:]\s*/, ''))}</Md>
            </button>
          ))}
        </div>
      )}
      {answered && b.solution_doc_id && b.solution_page && (
        <a className="btn quiet" href={`/api/doc/${b.solution_doc_id}/page/${b.solution_page}/image`} target="_blank" rel="noreferrer">
          <ImageOff aria-hidden="true" size={14} /> Open solution page
        </a>
      )}
      {!answered && <p className="hint">Type your reasoning in the box below.</p>}
      <AnimatePresence>
        {zoom && b.image && (
          <motion.div className="lightbox" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={() => setZoom(false)}>
            <img src={`/api/doc/${b.image.doc_id}/page/${b.image.page}/image`} alt="" />
            <button className="icon" aria-label="Close"><X aria-hidden="true" size={18} /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
