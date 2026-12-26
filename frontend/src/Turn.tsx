import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { motion } from 'motion/react'
import { Maximize2, X } from 'lucide-react'
import type { Block, Diagram as D } from './types'
import { Md } from './Md'
import { Tex } from './Tex'
import { SOL_END, SOL_START } from './docnav'
const Diagram = lazy(() => import('./Diagram').then((m) => ({ default: m.Diagram })))
import { SimFrame } from './Sim'
const StageUI = lazy(() => import('./StageUI').then((m) => ({ default: m.StageUI })))
import { ManimVideo } from './Manim'
import { QuestionCard, answered, splitOptions, type Expect } from './QuestionCard'
import { KINDS, StructuredCard, cardDone, type CardExpect } from './Cards'
import { CameraTour3D, ChalkReplay, EquationAnatomy, FieldExplorer, FrameCompare, LimitInspector, LinkedScrubber, MethodTree, StepMorph, TriplePlotStage, ZoomProof, type AnatomySpec, type ChalkSpec, type CompareSpec, type FieldSpec, type LimitSpec, type MorphSpec, type ProofSpec, type ScrubberSpec, type StageSpec, type Tour3DSpec, type TreeSpec } from './TeachTools'

type Seg =
  | { k: 'md'; text: string }
  | { k: 'diagram'; d: D }
  | { k: 'steps'; steps: { say: string; latex?: string }[] }
  | { k: 'choices'; options: string[] }
  | { k: 'sheet' }
  | { k: 'sim'; code: string }
  | { k: 'ui'; code: string }
  | { k: 'manim'; spec: Record<string, unknown> }
  | { k: 'anatomy'; spec: AnatomySpec }
  | { k: 'morph'; spec: MorphSpec }
  | { k: 'scrubber'; spec: ScrubberSpec }
  | { k: 'stage'; spec: StageSpec }
  | { k: 'compare'; spec: CompareSpec }
  | { k: 'tour3d'; spec: Tour3DSpec }
  | { k: 'chalk'; spec: ChalkSpec }
  | { k: 'limit'; spec: LimitSpec }
  | { k: 'tree'; spec: TreeSpec }
  | { k: 'field'; spec: FieldSpec }
  | { k: 'proof'; spec: ProofSpec }
  | { k: 'pending'; kind: string }

const json = <T,>(s: string): T | null => { try { return JSON.parse(s) as T } catch { return null } }

/** Split a teacher turn into prose and inline visuals. Works on half-streamed text too. */
export function parse(text: string): Seg[] {
  const out: Seg[] = []
  const re = /```(\w+)\s*\n?([\s\S]*?)```/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ k: 'md', text: text.slice(last, m.index) })
    const [, kind, body] = m
    if (kind === 'diagram') { const d = json<D>(body); if (d) out.push({ k: 'diagram', d }) }
    else if (kind === 'steps') { const s = json<{ steps: { say: string; latex?: string }[] }>(body); if (s?.steps) out.push({ k: 'steps', steps: s.steps }) }
    else if (kind === 'choices') { const c = json<{ options: string[] }>(body); if (c?.options) out.push({ k: 'choices', options: c.options }) }
    else if (kind === 'sheet') out.push({ k: 'sheet' })
    else if (kind === 'ui' || kind === 'jsx') out.push({ k: 'ui', code: body })
    else if (kind === 'sim' || kind === 'html') out.push({ k: 'sim', code: body })
    else if (kind === 'manim') { const m = json<Record<string, unknown>>(body); if (m) out.push({ k: 'manim', spec: m }) }
    else if (kind === 'anatomy') { const a = json<AnatomySpec>(body); if (a?.parts) out.push({ k: 'anatomy', spec: a }) }
    else if (kind === 'morph') { const mp = json<MorphSpec>(body); if (mp?.steps) out.push({ k: 'morph', spec: mp }) }
    else if (kind === 'scrubber') { const sc = json<ScrubberSpec>(body); if (sc?.param) out.push({ k: 'scrubber', spec: sc }) }
    else if (kind === 'stage') { const st = json<StageSpec>(body); if (st?.kind) out.push({ k: 'stage', spec: st }) }
    else if (kind === 'compare') { const cp = json<CompareSpec>(body); if (cp?.left && cp?.right) out.push({ k: 'compare', spec: cp }) }
    else if (kind === 'tour3d') { const t3 = json<Tour3DSpec>(body); if (t3?.views) out.push({ k: 'tour3d', spec: t3 }) }
    else if (kind === 'chalk') { const ck = json<ChalkSpec>(body); if (ck?.layers) out.push({ k: 'chalk', spec: ck }) }
    else if (kind === 'limit') { const lm = json<LimitSpec>(body); if (lm?.cases) out.push({ k: 'limit', spec: lm }) }
    else if (kind === 'tree') { const tr = json<TreeSpec>(body); if (tr?.root) out.push({ k: 'tree', spec: tr }) }
    else if (kind === 'field') { const fl = json<FieldSpec>(body); if (fl?.sources) out.push({ k: 'field', spec: fl }) }
    else if (kind === 'proof') { const pr = json<ProofSpec>(body); if (pr?.intuition) out.push({ k: 'proof', spec: pr }) }
    else if (kind !== 'meta') out.push({ k: 'md', text: m[0] })
    last = re.lastIndex
  }
  const rest = text.slice(last)
  const open = rest.indexOf('```')
  if (open >= 0) {  // a block is still streaming in
    if (open > 0) out.push({ k: 'md', text: rest.slice(0, open) })
    const kind = (rest.slice(open + 3).match(/^\w+/) ?? [''])[0]
    if (kind && kind !== 'meta') out.push({ k: 'pending', kind })
  } else if (rest.trim()) out.push({ k: 'md', text: rest })
  return out
}

const mathify = (t: string) => (!t.includes('$') && /\\[a-zA-Z]+|[\^_]/.test(t) ? `$${t}$` : t)

const metaOf = (text: string): { expect?: Expect & CardExpect; concept?: string } | null => {
  const m = text.match(/```meta\s*([\s\S]*?)```/)
  return m ? json(m[1]) : null
}

export function TeacherTurn({ text, live, latest, onPick, docId, onAnswer, msgId, onRepaired }: {
  text: string; live: boolean; latest: boolean; onPick: (t: string) => void
  docId?: number; onAnswer?: (text: string, confidence: string | null) => void
  msgId?: number; onRepaired?: (text: string) => void
}) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {  // a formula still broken after the renderer's repairs: ask Gemini to fix this message, once
    if (live || !msgId || !onRepaired) return
    const t = setTimeout(() => {
      const errs = [...(root.current?.querySelectorAll('.katex-error') ?? [])].map((e) => (e as HTMLElement).title || e.textContent || '').filter(Boolean)
      const key = `repaired:${msgId}`
      try { if (!errs.length || sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1') } catch { if (!errs.length) return }
      api.repairMsg(msgId, errs).then((r) => { if (r.repaired) onRepaired(r.text) }).catch(() => {})
    }, 400)
    return () => clearTimeout(t)
  }, [text, live, msgId, onRepaired])
  const segs = parse(text)
  const cardId = `${docId}:${text.length}:${text.slice(0, 40)}`
  const meta = !live && docId && onAnswer && (latest || answered.has(cardId) || cardDone(cardId)) ? metaOf(text) : null
  const kind = (KINDS as readonly string[]).includes(meta?.expect?.kind ?? '') ? meta!.expect!.kind : null
  const card = !!kind || !!meta?.expect?.answer  // a question with a known answer: a game card (kept once answered)
  let options: { k: string; text: string }[] = []
  if (card) {  // the "(A) ..." lines become tiles on the card instead of plain text
    for (const s of segs) if (s.k === 'md' && !options.length) { const r = splitOptions(s.text); if (r.options.length) { s.text = r.rest; options = r.options } }
  }
  return (
    <div ref={root} className={`turn ${live ? 'live' : ''}`}>
      {segs.map((s, i) => {
        if (s.k === 'md') return <Md key={i}>{s.text}</Md>
        if (s.k === 'diagram') return <Suspense key={i} fallback={<div className="muted small">Loading diagram…</div>}><Diagram d={s.d} /></Suspense>
        if (s.k === 'steps') return <Steps key={i} steps={s.steps} />
        if (s.k === 'choices') return card ? null : <Choices key={i} options={s.options} enabled={latest && !live} onPick={onPick} />  // the card has the tiles
        if (s.k === 'sheet') return null
        if (s.k === 'ui') return <Suspense key={'ui' + i} fallback={<div className="mui-streaming">Loading stage…</div>}><StageUI code={s.code} live={live} onAsk={latest ? (t) => onPick(t) : undefined} /></Suspense>
        if (s.k === 'sim') return <SimFrame key={'sim' + s.code.length + s.code.slice(0, 40)} code={s.code} onSay={latest ? (t) => onPick(t) : undefined} />
        if (s.k === 'anatomy') return <EquationAnatomy key={i} spec={s.spec} />
        if (s.k === 'morph') return <StepMorph key={i} spec={s.spec} />
        if (s.k === 'scrubber') return <LinkedScrubber key={i} spec={s.spec} />
        if (s.k === 'stage') return <TriplePlotStage key={i} spec={s.spec} />
        if (s.k === 'compare') return <FrameCompare key={i} spec={s.spec} />
        if (s.k === 'tour3d') return <CameraTour3D key={i} spec={s.spec} />
        if (s.k === 'chalk') return <ChalkReplay key={i} spec={s.spec} />
        if (s.k === 'limit') return <LimitInspector key={i} spec={s.spec} />
        if (s.k === 'tree') return <MethodTree key={i} spec={s.spec} />
        if (s.k === 'field') return <FieldExplorer key={i} spec={s.spec} />
        if (s.k === 'proof') return <ZoomProof key={i} spec={s.spec} />
        if (s.k === 'manim') return <ManimVideo key={i} spec={s.spec} />
        return <p key={i} className="drawing">{s.kind === 'diagram' ? 'Drawing…' : s.kind === 'sim' ? 'Coding an interactive visual…' : s.kind === 'manim' ? 'Planning an animation…' : s.kind === 'sheet' ? 'Writing the document…' : '…'}</p>
      })}
      {live && <span className="caret" />}
      {card && kind && <StructuredCard key={cardId} id={cardId} docId={docId!} concept={meta?.concept ?? ''} expect={meta!.expect!} options={options}
        onAnswer={onAnswer!} onHint={() => onPick('Give me a small hint, without giving the answer away.')} />}
      {card && !kind && <QuestionCard key={cardId} id={cardId} docId={docId!} concept={meta?.concept ?? ''} options={options}
        onAnswer={onAnswer!} onHint={() => onPick('Give me a small hint, without giving the answer away.')} />}
    </div>
  )
}

function Steps({ steps }: { steps: { say: string; latex?: string }[] }) {
  const [n, setN] = useState(1)
  return (
    <ol className="steps">
      {steps.slice(0, n).map((s, k) => (
        <motion.li key={k} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}>
          <Md inline>{s.say}</Md>
          {s.latex && <Tex display>{s.latex}</Tex>}
        </motion.li>
      ))}
      {n < steps.length && <li className="more"><button className="link" onClick={() => setN(n + 1)}>Show the next step</button></li>}
    </ol>
  )
}

function Choices({ options, enabled, onPick }: { options: string[]; enabled: boolean; onPick: (t: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <div className="choices">
      {options.map((o) => (
        <button key={o} className={`choice ${picked === o ? 'on' : ''}`} disabled={!enabled || !!picked}
          onClick={() => { setPicked(o); onPick(o) }}>
          <Md inline>{mathify(o)}</Md>
        </button>
      ))}
    </div>
  )
}

/** A question from the student's own CTS sheet, shown as the real page. */
export function CtsInline({ item }: { item: Block; latest?: boolean; onPick?: (t: string) => void }) {
  const [zoom, setZoom] = useState(false)
  if (!item.image) return null
  const src = `/api/doc/${item.image.doc_id}/page/${item.image.page}/image`
  return (
    <figure className="cts">
      <figcaption>From your CTS · {item.label} · page {item.image.page}</figcaption>
      <button className="ctsimg" onClick={() => setZoom(true)} aria-label="Enlarge"><img src={src} alt="" loading="lazy" /><span><Maximize2 aria-hidden="true" size={13} /></span></button>
      {/* options are answered on the question card above the page (shown once, not twice) */}
      {zoom && (
        <div className="lightbox" onClick={() => setZoom(false)}>
          <img src={src} alt="" /><button className="icon" aria-label="Close"><X aria-hidden="true" size={18} /></button>
        </div>
      )}
    </figure>
  )
}


/** Long documents (agent notes, study guides) with the same live visuals as the chat. In the reader, solutions
 *  (fenced by docnav.ts) can be hidden behind "Show solution" for practice. */
export function RichDoc({ text, practice = false }: { text: string; practice?: boolean }) {
  const out: { sol: boolean; node: React.ReactNode }[] = []
  let sol = false
  parse(text).forEach((s, i) => {
    if (s.k !== 'md') {
      const node = s.k === 'diagram' ? <Diagram key={i} d={s.d} /> : s.k === 'steps' ? <Steps key={i} steps={s.steps} />
        : s.k === 'sim' ? <SimFrame key={'sim' + s.code.length + s.code.slice(0, 40)} code={s.code} />
        : s.k === 'manim' ? <ManimVideo key={i} spec={s.spec} /> : null
      if (node) out.push({ sol, node })
      return
    }
    s.text.split(/^[ \t]*(%%sol-(?:start|end)%%)[ \t]*$/m).forEach((part, j) => {
      if (part === SOL_START || part === SOL_END) { sol = part === SOL_START; return }
      if (part.trim()) out.push({ sol, node: <Md key={`${i}.${j}`}>{part}</Md> })
    })
  })
  const groups: React.ReactNode[] = []
  for (let k = 0; k < out.length;) {
    if (!out[k].sol) { groups.push(out[k].node); k++; continue }
    const run: React.ReactNode[] = []
    while (k < out.length && out[k].sol) run.push(out[k++].node)
    groups.push(<Solution key={'sol' + k} hidden={practice}>{run}</Solution>)
  }
  return <div className="richdoc">{groups}</div>
}

function Solution({ hidden, children }: { hidden: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (!hidden) setOpen(false) }, [hidden])
  if (hidden && !open) return (
    <button className="solhide" onClick={() => setOpen(true)}>Try it first. <b>Show solution</b></button>
  )
  return <div className={'solution' + (hidden ? ' revealed' : '')}>{children}</div>
}
