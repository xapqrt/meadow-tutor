/**
 * The conversation, built on assistant-ui (open-source React chat framework, MIT).
 * assistant-ui owns the chat mechanics: viewport + auto-scroll, jump-to-latest, composer, stop, copy.
 * Our teacher (streaming, sources, diary) stays the backend via an external-store runtime.
 */
import { createContext, createElement, useContext, useEffect, useMemo, useRef } from 'react'
import {
  ActionBarPrimitive, AssistantRuntimeProvider, ComposerPrimitive, MessagePrimitive, ThreadPrimitive,
  useAui, useAuiState, useExternalStoreRuntime, type AppendMessage, type ThreadMessageLike,
} from '@assistant-ui/react'
import { ArrowDown, ArrowUp, Bookmark, Bot, Camera, Check, ChevronDown, ChevronRight, Copy, FileText, GraduationCap, Layers, Lightbulb, Loader2, Microscope, Shapes, Sigma, Sparkles, Square, X } from 'lucide-react'
import { toast } from 'sonner'
import { api } from './api'
import { T, type Ctx as CopyCtx } from './copy'
import { useState } from 'react'
import type { Block } from './types'
import { Md } from './Md'
import { CtsInline, TeacherTurn } from './Turn'
import { SheetCard } from './Panels'

export type Step = { id: string; text: string; done: boolean; detail: string }
export type Entry =
  | { key: string; kind: 'student'; text: string }
  | { key: string; kind: 'teacher'; text: string; live?: boolean; msgId?: number; steps?: Step[] }
  | { key: string; kind: 'cts'; item: Block }
  | { key: string; kind: 'sheet'; id: number; title: string }
  | { key: string; kind: 'note'; text: string }
  | { key: string; kind: 'job'; id: number; task: string; status: string; steps: { text: string; done: boolean }[]; sheet_id: number | null; error: string | null }

export type Img = { type: 'image'; mimeType: string; data: string }
type Ctx = {
  send: (t: string) => void; openSheet: (id: number) => void; lastKey: string | undefined; busy: boolean; images: Img[]; setImages: (i: Img[]) => void
  agentMode: boolean; setAgentMode: (v: boolean) => void; docId: number; confidence: string | null; setConfidence: (c: string | null) => void
  awaiting: boolean; ctx: CopyCtx; onSaved: () => void; answer: (t: string, c: string | null) => void
  repaired: (key: string, text: string) => void
}
const ChatCtx = createContext<Ctx>({ send: () => {}, openSheet: () => {}, lastKey: undefined, busy: false, images: [], setImages: () => {}, agentMode: false, setAgentMode: () => {},
  docId: 0, confidence: null, setConfidence: () => {}, awaiting: false, ctx: {}, onSaved: () => {}, answer: () => {}, repaired: () => {} })

/** The readable part of a teacher message, for quoting it back. */
const plain = (t: string) => t.replace(/```[\s\S]*?```/g, ' ').replace(/[*_#>`]|==|\|\|/g, '').replace(/\s+/g, ' ').trim()

const toMessage = (e: Entry): ThreadMessageLike => {
  if (e.kind === 'student') return { id: e.key, role: 'user', content: [{ type: 'text', text: e.text }] }
  const text = e.kind === 'teacher' || e.kind === 'note' ? e.text : e.kind === 'job' ? e.task : ''
  const running = e.kind === 'teacher' && e.live
  return {
    id: e.key, role: 'assistant', content: [{ type: 'text', text }],
    status: running ? { type: 'running' } : { type: 'complete', reason: 'stop' },
    metadata: { custom: { entry: e } },
  }
}

export function ChatThread({ entries, busy, onSend, onCancel, onOpenSheet, header, images, setImages, agentMode, setAgentMode, docId, confidence, setConfidence, awaiting, ctx, onSaved, onAnswer, onRepaired }: {
  entries: Entry[]; busy: boolean; onSend: (t: string) => void; onCancel: () => void
  images: Img[]; setImages: (i: Img[]) => void; agentMode: boolean; setAgentMode: (v: boolean) => void
  onOpenSheet: (id: number) => void; header: React.ReactNode
  docId: number; confidence: string | null; setConfidence: (c: string | null) => void; awaiting: boolean; ctx: CopyCtx; onSaved: () => void
  onAnswer: (t: string, c: string | null) => void; onRepaired: (key: string, text: string) => void
}) {
  // the latest teacher turn stays live until you reply, even when its CTS page image (or a note) comes after it
  const lastKey = useMemo(() => {
    const last = [...entries].reverse().find((e) => e.kind === 'teacher' || e.kind === 'student')
    return last?.kind === 'teacher' ? last.key : undefined
  }, [entries])
  const runtime = useExternalStoreRuntime<Entry>({
    messages: entries,
    convertMessage: toMessage,
    isRunning: busy,
    onNew: async (m: AppendMessage) => {
      const text = m.content.map((p) => (p.type === 'text' ? p.text : '')).join('').trim()
      if (text) onSend(text)
    },
    onCancel: async () => onCancel(),
  })
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ChatCtx.Provider value={{ send: onSend, openSheet: onOpenSheet, lastKey, busy, images, setImages, agentMode, setAgentMode, docId, confidence, setConfidence, awaiting, ctx, onSaved, answer: onAnswer, repaired: onRepaired }}>
        <ThreadPrimitive.Root className="thread">
          <ThreadPrimitive.Viewport className="viewport" autoScroll={false}>
            <FollowBottom />
            <div className="convo">
              <SelectExplain />
              {entries.length === 0 && (
                <div className="chatwelcome">
                  <GraduationCap aria-hidden="true" size={20} />
                  <p><b>Ask me anything about this chapter.</b></p>
                  <p>Type below, attach a photo of your working, or switch to Agent mode for bigger jobs.</p>
                </div>
              )}
              {header}
              <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
            </div>
            <ThreadPrimitive.ViewportFooter className="vfooter">
              <ThreadPrimitive.ScrollToBottom className="tobottom" aria-label="Jump to latest"><ArrowDown aria-hidden="true" size={16} /></ThreadPrimitive.ScrollToBottom>
              <Composer />
            </ThreadPrimitive.ViewportFooter>
          </ThreadPrimitive.Viewport>
        </ThreadPrimitive.Root>
      </ChatCtx.Provider>
    </AssistantRuntimeProvider>
  )
}

/** Follow new text only while you are already at the bottom; scroll up and it leaves you alone (the library version
 *  kept snapping back on every streamed word and every visual resize, so you could not scroll while it wrote). */
function FollowBottom() {
  const mark = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const vp = mark.current?.closest('.viewport') as HTMLElement | null
    const inner = vp?.querySelector('.convo')
    if (!vp || !inner) return
    let stick = true
    const onScroll = () => { stick = vp.scrollHeight - vp.scrollTop - vp.clientHeight < 80 }
    const onUser = (e: Event) => { if (e.type !== 'wheel' || (e as WheelEvent).deltaY < 0) stick = false }  // any upward intent wins at once
    vp.addEventListener('scroll', onScroll, { passive: true })
    vp.addEventListener('wheel', onUser, { passive: true })
    vp.addEventListener('touchmove', onUser, { passive: true })
    const ro = new ResizeObserver(() => { if (stick) vp.scrollTop = vp.scrollHeight })
    ro.observe(inner)
    vp.scrollTop = vp.scrollHeight
    return () => { vp.removeEventListener('scroll', onScroll); vp.removeEventListener('wheel', onUser); vp.removeEventListener('touchmove', onUser); ro.disconnect() }
  }, [])
  return <span ref={mark} hidden />
}

function UserMessage() {
  const text = useAuiState((s) => s.message.content.map((p) => (p.type === 'text' ? p.text : '')).join(''))
  return (
    <MessagePrimitive.Root className="you"><Md>{text}</Md></MessagePrimitive.Root>
  )
}

function AssistantMessage() {
  const { send, openSheet, lastKey, busy, docId, onSaved, answer, repaired } = useContext(ChatCtx)
  const entry = useAuiState((s) => (s.message.metadata.custom as { entry?: Entry }).entry)
  if (!entry) return null
  if (entry.kind === 'cts') return <MessagePrimitive.Root><CtsInline item={entry.item} latest={entry.key === lastKey && !busy} onPick={send} /></MessagePrimitive.Root>
  if (entry.kind === 'sheet') return <MessagePrimitive.Root><SheetCard title={entry.title} onOpen={() => openSheet(entry.id)} /></MessagePrimitive.Root>
  if (entry.kind === 'note') return <MessagePrimitive.Root><p className="note">{entry.text}</p></MessagePrimitive.Root>
  if (entry.kind === 'job') return <MessagePrimitive.Root><JobCard job={entry} onOpen={openSheet} /></MessagePrimitive.Root>
  if (entry.kind !== 'teacher') return null
  return (
    <MessagePrimitive.Root className="tblock" id={entry.msgId ? `m${entry.msgId}` : undefined}>
      {!!entry.steps?.length && <Activity steps={entry.steps} live={!!entry.live} />}
      {(entry.text || !entry.live) && <TeacherTurn text={entry.text} live={!!entry.live && !!entry.text} latest={entry.key === lastKey && !busy} onPick={send} docId={docId} onAnswer={answer}
        msgId={entry.msgId} onRepaired={(t) => repaired(entry.key, t)} />}
      {!entry.live && entry.text && (
        <ActionBarPrimitive.Root className="actions" hideWhenRunning autohide="not-last">
          <ActionBarPrimitive.Copy className="act" aria-label="Copy" title="Copy"><Copy aria-hidden="true" size={14} /></ActionBarPrimitive.Copy>
          <MsgActions text={entry.text} disabled={busy} send={send} docId={docId} onSaved={onSaved} />
        </ActionBarPrimitive.Root>
      )}
    </MessagePrimitive.Root>
  )
}

/** Under each teacher message: re-explain it another way, or keep it (a review card, or a line in your notes). */
function MsgActions({ text, disabled, send, docId, onSaved }: { text: string; disabled: boolean; send: (t: string) => void; docId: number; onSaved: () => void }) {
  const q = plain(text).slice(0, 160)
  const A = T.actions
  return (
    <>
      <button className="act lab" disabled={disabled} onClick={() => send(A.simplerAsk(q))} title={A.simpler}><Lightbulb aria-hidden="true" size={14} /><span>{A.simpler}</span></button>
      <button className="act lab" disabled={disabled} onClick={() => send(A.deeperAsk(q))} title={A.deeper}><Microscope aria-hidden="true" size={14} /><span>{A.deeper}</span></button>
      <button className="act lab" disabled={disabled} onClick={() => send(A.exampleAsk(q))} title={A.example}><Shapes aria-hidden="true" size={14} /><span>{A.example}</span></button>
      <button className="act" title={A.flashcard} aria-label={A.flashcard}
        onClick={() => api.flashcard(docId, text).then(() => toast.success('Saved as a review card', { description: 'It comes back as a fresh question before you forget it.' })).catch((e) => toast.error(String(e.message)))}><Layers aria-hidden="true" size={14} /></button>
      <button className="act" title={A.notes} aria-label={A.notes}
        onClick={() => api.saveNote(docId, text).then(() => { toast.success('Added to My notes'); onSaved() }).catch((e) => toast.error(String(e.message)))}><Bookmark aria-hidden="true" size={14} /></button>
    </>
  )
}

/** Select any words in a lesson: a small "Explain this" answers in place, without derailing the lesson. */
function SelectExplain() {
  const { send, docId } = useContext(ChatCtx)
  const [sel, setSel] = useState<{ text: string; ctx: string; x: number; y: number } | null>(null)
  const [ans, setAns] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const up = (e: MouseEvent) => {
      if (box.current?.contains(e.target as Node)) return
      setTimeout(() => {
        const s = window.getSelection()
        const t = s?.toString().trim() ?? ''
        const host = s?.anchorNode?.parentElement?.closest('.tblock')
        if (!s || !host || t.length < 3 || t.length > 300) { setSel(null); setAns(null); return }
        const r = s.getRangeAt(0).getBoundingClientRect()
        setSel({ text: t, ctx: plain(host.textContent ?? '').slice(0, 1500), x: r.left + r.width / 2, y: r.top }); setAns(null)
      }, 0)
    }
    document.addEventListener('mouseup', up)
    return () => document.removeEventListener('mouseup', up)
  }, [])
  if (!sel) return null
  return (
    <div ref={box} className="selpop" style={{ left: Math.max(170, Math.min(window.innerWidth - 170, sel.x)), top: Math.max(70, sel.y - 8) }}>
      {ans == null ? (
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true)
          try { setAns((await api.explain(docId, sel.text, sel.ctx)).text) } catch (e) { setAns(`Couldn't explain that just now. ${(e as Error).message}`) } finally { setBusy(false) }
        }}>{busy ? <Loader2 aria-hidden="true" size={13} className="spin" /> : <Sparkles aria-hidden="true" size={13} />} {T.explainThis}</button>
      ) : (
        <div className="selans">
          <Md>{ans}</Md>
          <div className="selacts">
            <button className="link" onClick={() => { send(`About “${sel.text}”: can you go over this with me?`); setSel(null) }}>{T.askInChat}</button>
            <button className="icon sm" aria-label="Close" onClick={() => setSel(null)}><X aria-hidden="true" size={13} /></button>
          </div>
        </div>
      )}
    </div>
  )
}

function Composer() {
  const { busy, images, setImages, agentMode, setAgentMode, confidence, setConfidence, awaiting, ctx } = useContext(ChatCtx)
  const aui = useAui()
  const text = useAuiState((st) => st.composer.text)
  const [math, setMath] = useState(false)
  const photo = (f: File | undefined) => {
    if (!f) return
    const r = new FileReader()
    r.onload = () => setImages([...images, { type: 'image', mimeType: f.type || 'image/png', data: String(r.result).split(',')[1] }])
    r.readAsDataURL(f)
  }
  return (
    <div className="composer2">
      {images.length > 0 && (
        <div className="attached">
          {images.map((im, i) => (
            <span key={i}><img src={`data:${im.mimeType};base64,${im.data}`} alt="" />
              <button aria-label="Remove photo" onClick={() => setImages(images.filter((_, k) => k !== i))}><X aria-hidden="true" size={12} /></button></span>
          ))}
        </div>
      )}
      {math && <MathInput onInsert={(latex) => { aui.composer().setText(`${text}${text && !text.endsWith(' ') ? ' ' : ''}$${latex}$ `); setMath(false) }} onClose={() => setMath(false)} />}
      {awaiting && !agentMode && (
        <div className="sure">
          <span>{T.sureLabel}</span>
          {Object.entries(T.sure).map(([k2, label]) => (
            <button key={k2} className={confidence === k2 ? 'on' : ''} onClick={() => setConfidence(confidence === k2 ? null : k2)}>{label}</button>
          ))}
        </div>
      )}
      <ComposerPrimitive.Root className={`box ${agentMode ? 'agent' : ''}`}>
        <div className="modes">
          <button type="button" className={!agentMode ? 'on' : ''} onClick={() => setAgentMode(false)} title="Chat with your teacher"><GraduationCap aria-hidden="true" size={14} /> Teach</button>
          <button type="button" className={agentMode ? 'on' : ''} onClick={() => setAgentMode(true)} title="Give a big job to the agent"><Bot aria-hidden="true" size={14} /> Agent</button>
        </div>
        <ComposerPrimitive.Input className="cinput" rows={1} autoFocus submitMode="enter"
          placeholder={agentMode ? T.agentPlaceholder(ctx) : T.composer(busy)} />
        <button type="button" className="tool" title="Type maths" aria-label="Type maths" aria-pressed={math} onClick={() => setMath((m) => !m)}><Sigma aria-hidden="true" size={16} /></button>
        <label className="tool" title="Attach a photo of your working" aria-label="Attach a photo"><Camera aria-hidden="true" size={16} />
          <input aria-label="Attach a photo" type="file" accept="image/*" hidden onChange={(e) => photo(e.target.files?.[0])} /></label>
        {busy && !agentMode
          ? <ComposerPrimitive.Cancel className="send stop" aria-label="Stop"><Square aria-hidden="true" size={13} /></ComposerPrimitive.Cancel>
          : <ComposerPrimitive.Send className="send" aria-label="Send"><ArrowUp aria-hidden="true" size={17} /></ComposerPrimitive.Send>}
      </ComposerPrimitive.Root>
    </div>
  )
}

/** Typing maths with MathLive (open-source maths keyboard): the formula goes into the message as LaTeX. */
export function MathInput({ onInsert, onClose }: { onInsert: (latex: string) => void; onClose: () => void }) {
  const [latex, setLatex] = useState('')
  useEffect(() => { void import('mathlive') }, [])
  const field = (el: HTMLElement | null) => {
    const w = el as (HTMLElement & { _wired?: boolean; value?: string }) | null
    if (!w || w._wired) return
    w._wired = true
    w.addEventListener('input', () => setLatex(w.value ?? ''))
    setTimeout(() => w.focus(), 30)
  }
  return (
    <div className="mathpop">
      {createElement('math-field', { ref: field, class: 'mf', 'math-virtual-keyboard-policy': 'auto' })}
      <button type="button" className="btn primary" disabled={!latex} onClick={() => onInsert(latex)}>Insert</button>
      <button type="button" className="icon" aria-label="Close" onClick={onClose}><X aria-hidden="true" size={15} /></button>
    </div>
  )
}

/** An agent job, live: its steps tick off as it works; the finished document opens in the side pane. */
function JobCard({ job, onOpen }: { job: Extract<Entry, { kind: 'job' }>; onOpen: (id: number) => void }) {
  const running = job.status === 'running' || job.status === 'queued'
  return (
    <div className={`job ${job.status}`}>
      <div className="jhead"><Bot aria-hidden="true" size={15} /><b>{running ? 'Agent working' : job.status === 'done' ? 'Agent finished' : 'Agent stopped'}</b><span>{job.task}</span></div>
      <ul>
        {job.steps.slice(-7).map((x, i) => (
          <li key={i} className={x.done ? 'done' : ''}>{x.done ? <Check aria-hidden="true" size={13} /> : <Loader2 aria-hidden="true" size={13} className="spin" />}{x.text}</li>
        ))}
      </ul>
      {job.sheet_id && <button className="btn primary" onClick={() => onOpen(job.sheet_id!)}><FileText aria-hidden="true" size={14} /> Open the document</button>}
      {job.error && <p className="note">{job.error}</p>}
    </div>
  )
}

/** What the teacher is doing behind the scenes: live while it works, folded into one line after. */
function Activity({ steps, live }: { steps: Step[]; live: boolean }) {
  const [open, setOpen] = useState(false)
  const show = live || open
  return (
    <div className="activity">
      {!live && (
        <button className="actsum" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? <ChevronDown aria-hidden="true" size={13} /> : <ChevronRight aria-hidden="true" size={13} />}
          {steps.filter((x) => !x.id.startsWith('after')).slice(0, 2).map((x) => x.text).join(' · ')}
          {steps.length > 2 && ` · +${steps.length - 2}`}
        </button>
      )}
      {show && (
        <ul>
          {steps.map((x) => (
            <li key={x.id} className={x.done ? 'done' : ''}>
              {x.done ? <Check aria-hidden="true" size={13} /> : <Loader2 aria-hidden="true" size={13} className="spin" />}
              <span>{x.text}{x.detail && <small>{x.detail}</small>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
