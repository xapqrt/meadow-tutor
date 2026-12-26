import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, Bot, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, FileText, Focus, House, Maximize2, Menu, Minimize2, PanelLeft, PanelRight, PencilLine, Plus, Settings2, Sprout, StickyNote, X } from 'lucide-react'
import { api, teachStream, type Ledger, type NowLearning, type OvernightSession, type Source, type TeacherCfg } from './api'
import { T, subjectColor } from './copy'
import { confetti, Flashcards, MindMap, Quiz, StudioPanel } from './Studio'
import type { Chapter, Doc, Goal, Settings, Sheet } from './types'
import { CiteContext, Md } from './Md'
import { MistakesView, SheetPane, masteryColor } from './Panels'
import { SessionPill } from './Widgets'
import { ExamView, Today, type TodayData } from './Today'
import { initialDeskView, writeDeskView, type DeskView } from './deskView'
import { analyse, outlineOf } from './docnav'
const Review = lazy(() => import('./Review').then((m) => ({ default: m.Review })))
import { ChatThread, type Entry, type Img } from './Chat'
const StageMode = lazy(() => import('./StageMode').then((m) => ({ default: m.StageMode })))
import { Toaster, toast } from 'sonner'
const Palette = lazy(() => import('./Palette').then((m) => ({ default: m.Palette })))

const DEFAULTS: Settings = { left: true, leftW: 280, rightW: 400, font: 'serif', size: 19, accent: 'auto', focus: false, grid: false, theme: 'meadow', motion: true, celebrate: true }

function useSettings() {
  const [s, set] = useState<Settings>(() => {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('settings6') ?? '{}') } } catch { return DEFAULTS }
  })
  useEffect(() => { try { localStorage.setItem('settings6', JSON.stringify(s)) } catch { /* private mode */ } }, [s])
  return [s, (p: Partial<Settings>) => set((o) => ({ ...o, ...p }))] as const
}

type View = 'home' | 'chat' | 'mistakes' | 'exam' | 'review'
type Right = { kind: 'notebook' } | { kind: 'studio' } | { kind: 'source'; doc: number; page: number } | { kind: 'sheet' }
type Covered = { topics: { concept: string; ts: number; msg_id: number; summary: string; mastery: number | null }[]; due: number }

const parseHash = (): { docId: number | null; view: View } => {
  const m = location.hash.match(/^#\/c\/(\d+)(\/mistakes)?/)
  if (location.hash === '#/review') return { docId: null, view: 'review' }
  return m ? { docId: +m[1], view: m[2] ? 'mistakes' : 'chat' } : { docId: null, view: 'home' }
}
const dayLabel = (ts: number) => new Date(ts * 1000).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })

let n = 0
const k = () => `e${++n}`

/** A spoken turn is saved with a note for the teacher ("(spoken; paused 2.1 s, sounded unsure)"): never shown to the student. */
const shownStudentText = (t: string) => t.replace(/^\(spoken[^)]*\)\s*/, '')

export default function App() {
  const [st, setSt] = useSettings()
  const [docs, setDocs] = useState<Doc[]>([])
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [restoredDesk] = useState<DeskView | null>(() => initialDeskView(parseHash()))
  const [docId, setDocId] = useState<number | null>(() => parseHash().docId ?? restoredDesk?.docId ?? null)
  const [view, setView] = useState<View>(() => {
    const h = parseHash()
    if (h.docId != null || h.view !== 'home') return h.view
    return restoredDesk?.view ?? 'home'
  })
  const [entries, setEntries] = useState<Entry[]>([])
  const [covered, setCovered] = useState<Covered | null>(null)
  const [sheets, setSheets] = useState<{ id: number; title: string; kind?: string }[]>([])
  const [making, setMaking] = useState<string[]>([])
  const [streak, setStreak] = useState(0)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [goal, setGoal] = useState<Goal | null>(null)
  const [busy, setBusy] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [srcs, setSrcs] = useState<Source[]>([])
  const [right, setRight] = useState<Right>({ kind: 'notebook' })
  const [showRight, setShowRight] = useState(true)
  const [sideOpen, setSideOpen] = useState(false)
  const depth = useRef(0)  // in-app history entries, so Back never leaves the app
  const [tab, setTab] = useState<'notebook' | 'studio'>('notebook')  // where closing a sheet or page returns to
  const opened = useRef<Set<number>>(new Set())
  const [images, setImages] = useState<Img[]>([])
  const [agentMode, setAgentMode] = useState(false)
  const [stageMode, setStageMode] = useState(true)
  const [prepared, setPrepared] = useState<OvernightSession | null>(null)
  const [palette, setPalette] = useState(false)
  const pendingAsk = useRef<string | null>(null)
  const [todayData, setTodayData] = useState<TodayData | null>(null)
  const [exam, setExam] = useState<Parameters<typeof ExamView>[0]['exam'] | null>(null)
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [openC, setOpenC] = useState<string | null>(() => restoredDesk?.card ?? null)
  const [cmap, setCmap] = useState<Awaited<ReturnType<typeof api.map>> | null>(null)
  const [now, setNow] = useState<NowLearning | null>(null)
  const [confidence, setConfidence] = useState<string | null>(null)  // how sure they are about the answer they are typing
  const [awaiting, setAwaiting] = useState(false)  // the teacher just asked something: offer the sure / guessing chips
  const pendingJump = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const celebrateRef = useRef(st.celebrate)
  useEffect(() => { celebrateRef.current = st.celebrate }, [st.celebrate])
  const doc = docs.find((d) => d.id === docId) ?? null

  const refresh = useCallback(() => {
    api.library().then(setDocs).catch(() => {})
    api.chapters().then(setChapters).catch(() => {})
  }, [])
  useEffect(() => { api.overnightSession(docId ?? undefined).then((r) => setPrepared(r.session)).catch(() => {}) }, [docId])
  const refreshSide = useCallback((id: number) => {
    api.bootstrap(id).then((b) => {
      setCovered(b.covered)
      setCmap(b.map)
      setLedger(b.ledger)
      setSheets(b.notebook.sheets)
      setSrcs(b.sources)
      setNow(b.now)
    }).catch(() => {})
  }, [])
  useEffect(() => {  // real-time SSE push for OCR/build updates (replaces 4s polling)
    if (docId == null) return
    // only while the tab is visible: an open connection from a background tab would keep waking the idle server
    let es: EventSource | null = null
    const onUpdate = (ev: MessageEvent) => {
      try {
        const d = JSON.parse(ev.data)
        if (!d.doc_id || d.doc_id === docId) refreshSide(docId)
      } catch { refreshSide(docId) }
    }
    const open = () => { if (es || document.hidden) return; es = new EventSource('/api/events'); es.addEventListener('chapter_update', onUpdate) }
    const close = () => { es?.removeEventListener('chapter_update', onUpdate); es?.close(); es = null }
    const onVis = () => { if (document.hidden) close(); else { open(); refreshSide(docId) } }
    open()
    document.addEventListener('visibilitychange', onVis)
    return () => { document.removeEventListener('visibilitychange', onVis); close() }
  }, [docId, refreshSide])
  useEffect(() => {  // gentle 15s fallback only while background OCR/build is actively running
    if (docId == null || !(srcs.some((x) => x.ocr.running) || cmap?.building.length)) return
    const t = setInterval(() => refreshSide(docId), 15000)
    return () => clearInterval(t)
  }, [docId, srcs, cmap?.building.length, refreshSide])
  const refreshToday = useCallback(() => { api.today().then(setTodayData).catch(() => {}) }, [])
  const refreshGoal = useCallback(() => { api.goal().then(setGoal).catch(() => {}); api.stats().then((x) => setStreak(x.streak)).catch(() => {}) }, [])
  useEffect(() => { refresh(); refreshGoal(); refreshToday() }, [refresh, refreshGoal, refreshToday])

  useEffect(() => {
    const target = view === 'home' ? '#/' : view === 'exam' ? '#/exam' : view === 'review' ? '#/review' : `#/c/${docId}${view === 'mistakes' ? '/mistakes' : ''}`
    if (location.hash === target) return
    if (!location.hash || location.hash === '#') history.replaceState(null, '', target)
    else { history.pushState(null, '', target); depth.current++ }
  }, [view, docId])
  useEffect(() => {  // remember the desk: reopening the app lands on the chapter (and open concept card) you left
    writeDeskView(docId != null && (view === 'chat' || view === 'mistakes') ? { docId, view, card: openC } : null)
  }, [docId, view, openC])
  useEffect(() => {  // an open concept card belongs to its own chapter, never the next one
    setOpenC(docId != null && restoredDesk?.docId === docId && restoredDesk?.card ? restoredDesk.card : null)
  }, [docId])  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {  // a saved desk pointing at a chapter that no longer exists goes home
    if (!restoredDesk || docId !== restoredDesk.docId || (view !== 'chat' && view !== 'mistakes')) return
    if (!chapters.length || chapters.some((c) => c.id === docId)) return
    setDocId(null); setView('home')
  }, [chapters, docId, view, restoredDesk])
  useEffect(() => {
    const onPop = () => {
      depth.current = Math.max(0, depth.current - 1)
      const r = parseHash()
      if (r.docId != null) setDocId(r.docId)
      if (r.view === 'review') { setView('review'); return }
      setView(location.hash === '#/exam' ? 'home' : r.view)  // an exam can't be resumed from the URL
      setSheet(null); setRight({ kind: 'notebook' })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const back = () => { if (depth.current > 0) history.back(); else if (view === 'mistakes') setView('chat'); else goHome() }
  const goHome = () => { setView('home'); refresh(); refreshGoal(); refreshToday() }
  const closeArtifact = () => { setSheet(null); setRight({ kind: tab }) }
  const sideOutline = useMemo(() => {
    if (right.kind !== 'sheet' || !sheet) return []
    try { return outlineOf(analyse(sheet.markdown ?? '')) } catch { return [] }
  }, [right.kind, sheet])

  /* one teacher turn, streamed into the conversation */
  const say = useCallback(async (id: number, message: string, imgs?: Img[], conf?: string | null, opts?: { stageMode?: boolean; stageState?: Record<string, unknown> }) => {
    const tk = k()
    setAwaiting(false)
    setBusy(true)
    if (message !== '__start__') setEntries((e) => [...e, { key: k(), kind: 'student', text: message }])
    setEntries((e) => [...e, { key: tk, kind: 'teacher', text: '', live: true }])
    const ac = new AbortController()
    abortRef.current = ac
    try {
      await teachStream(id, message, (ev) => {
        if (ev.t === 'delta') setEntries((e) => e.map((x) => (x.key === tk && x.kind === 'teacher' ? { ...x, text: x.text + ev.text } : x)))
        else if (ev.t === 'status') setEntries((e) => e.map((x) => {
          if (x.key !== tk || x.kind !== 'teacher') return x
          const steps = [...(x.steps ?? [])]
          const i = steps.findIndex((p) => p.id === ev.id)
          const step = { id: ev.id, text: ev.text, done: ev.done, detail: ev.detail }
          if (i >= 0) steps[i] = step; else steps.push(step)
          return { ...x, steps }
        }))
        else if (ev.t === 'meta') {
          const g = ev.meta.graded as { correct?: boolean } | null
          if (g?.correct && celebrateRef.current) confetti(window.innerWidth / 2, window.innerHeight - 140)
          const mv = String(ev.meta.move ?? '')
          setAwaiting(!ev.meta.expect && ['question', 'probe', 'practice', 'teach_back', 'review'].includes(mv))  // questions with a key get the card
          setEntries((e) => e.map((x) => (x.key === tk && x.kind === 'teacher' ? { ...x, live: false, msgId: ev.msg_id } : x)))
        }
        else if (ev.t === 'cts') setEntries((e) => [...e, ...ev.practice.items.slice(0, 1).map((item) => ({ key: k(), kind: 'cts' as const, item }))])
        else if (ev.t === 'sheet') { setEntries((e) => [...e, { key: k(), kind: 'sheet', id: ev.id, title: ev.title }]); api.getSheet(ev.id).then((x) => { setSheet(x); setRight({ kind: 'sheet' }); setShowRight(true) }) }
        else if (ev.t === 'note' || ev.t === 'error') setEntries((e) => [...e, { key: k(), kind: 'note', text: ev.text }])
      }, ac.signal, imgs, conf, opts)
    } catch (err) {
      if (!ac.signal.aborted) setEntries((e) => [...e, { key: k(), kind: 'note', text: `Lost the connection to Gemini. ${(err as Error).message}` }])
    } finally {
      setEntries((e) => e.map((x) => (x.key === tk && x.kind === 'teacher' ? { ...x, live: false } : x)).filter((x) => !(x.kind === 'teacher' && !x.text && !x.steps?.length)))
      setBusy(false)
      refreshSide(id); refreshGoal(); refresh()
    }
  }, [refreshSide, refreshGoal, refresh])

  const reloadMessages = useCallback(async (id: number) => {
    const msgs = await api.messages(id).catch(() => null)
    if (!msgs) return
    const out: Entry[] = []
    let day = ''
    for (const m of msgs) {
      const d = m.ts ? dayLabel(m.ts) : ''
      if (d && d !== day) { day = d; out.push({ key: k(), kind: 'note', text: d }) }
      if (m.kind === 'turn') out.push({ key: k(), kind: 'teacher', text: m.text, msgId: m.id })
      else if (m.kind === 'text' && m.role === 'student') out.push({ key: k(), kind: 'student', text: shownStudentText(m.text) })
      else if (m.kind === 'cts' && m.ref) {
        const p = await api.getPractice(m.ref).catch(() => null)
        if (p?.items[0]) out.push({ key: k(), kind: 'cts', item: p.items[0] })
      }
    }
    setEntries(out)
    refreshSide(id)
    refreshGoal()
    refresh()
  }, [refreshSide, refreshGoal, refresh])

  /* open a chapter: restore the whole conversation; the teacher opens the session itself */
  useEffect(() => {
    if (docId == null) return
    let dead = false
    abortRef.current?.abort()  // the server still finishes and saves that reply
    setBusy(false)
    const load = async () => {
      const msgs = await api.messages(docId).catch(() => [])
      const out: Entry[] = []
      let day = ''
      for (const m of msgs) {
        const d = m.ts ? dayLabel(m.ts) : ''
        if (d && d !== day) { day = d; out.push({ key: k(), kind: 'note', text: d }) }
        if (m.kind === 'turn') out.push({ key: k(), kind: 'teacher', text: m.text, msgId: m.id })
        else if (m.kind === 'text' && m.role === 'student') out.push({ key: k(), kind: 'student', text: shownStudentText(m.text) })
        else if (m.kind === 'cts' && m.ref) {
          const p = await api.getPractice(m.ref).catch(() => null)
          if (p?.items[0]) out.push({ key: k(), kind: 'cts', item: p.items[0] })
        }
      }
      if (dead) return
      const last = msgs[msgs.length - 1]
      const writing = last?.role === 'student' && last.ts && Date.now() / 1000 - last.ts < 180
      if (writing) {  // you left mid-reply: it is still being written on the server
        out.push({ key: 'pending', kind: 'teacher', text: '', live: true, steps: [{ id: 'w', text: 'Finishing the reply you left…', done: false, detail: '' }] })
        setEntries(out); setBusy(true)
        setTimeout(() => { if (!dead) load() }, 2500)
        return
      }
      setBusy(false)
      setEntries(out); setSheet(null); refreshSide(docId)
      if (pendingJump.current) { const m = pendingJump.current; pendingJump.current = null; setTimeout(() => document.getElementById(`m${m}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120); return }
      // open a new session after a 2-hour break, but never stack a second opener on a teacher question you have not
      // answered yet (unless it is more than 12 hours old)
      const age = last?.ts ? Date.now() / 1000 - last.ts : Infinity
      const stale = !last || (age > 2 * 3600 && (last.role === 'student' || age > 12 * 3600))
      const lastT = [...out].reverse().find((x) => x.kind === 'teacher' || x.kind === 'student')
      setAwaiting(lastT?.kind === 'teacher' && !/"expect":\s*\{/.test(lastT.text) && /\?\s*$/.test(lastT.text.replace(/```[\s\S]*?```/g, '').trim()))
      if (pendingAsk.current) { const t = pendingAsk.current; pendingAsk.current = null; opened.current.add(docId); say(docId, t) }
      else if (stale && !opened.current.has(docId)) { opened.current.add(docId); say(docId, '__start__') }
    }
    load()
    return () => { dead = true }
  }, [docId, refreshSide, say])


  const accent = st.accent !== 'auto' ? st.accent : doc?.subject ? subjectColor(doc.subject) : 'var(--subj-maths)'
  const startJob = async (id: number, task: string) => {
    const jb = await api.agent(id, task)
    setEntries((e) => [...e, { key: k(), kind: 'student', text: task }, { key: `job${jb.id}`, kind: 'job', ...jb }])
    toast('Agent started', { description: task.slice(0, 80) })
  }
  const send = (t: string) => {
    if (!doc || !t.trim()) return
    if (agentMode) { startJob(doc.id, t.trim()); return }
    if (busy) return
    say(doc.id, t.trim(), images, confidence)
    setImages([]); setConfidence(null)
  }
  // agent jobs run for minutes: keep their cards live, and tell the student when one finishes
  useEffect(() => {
    const live = entries.filter((e): e is Extract<Entry, { kind: 'job' }> => e.kind === 'job' && (e.status === 'running' || e.status === 'queued'))
    if (!live.length) return
    const t = setInterval(async () => {
      for (const jb of live) {
        const nj = await api.job(jb.id).catch(() => null)
        if (!nj) continue
        setEntries((e) => e.map((x) => (x.kind === 'job' && x.id === nj.id ? { ...x, ...nj } : x)))
        if (nj.status === 'done') { toast.success('Agent finished', { description: nj.task.slice(0, 80) }); if (docId) refreshSide(docId) }
        if (nj.status === 'failed') toast.error('Agent stopped', { description: nj.error ?? '' })
      }
    }, 3000)
    return () => clearInterval(t)
  }, [entries, docId, refreshSide])
  const openChapter = useCallback((id: number, v: View = 'chat') => { setDocId(id); setView(v); setSheet(null) }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inInput = !!(e.target as HTMLElement)?.closest?.('input,textarea,[contenteditable="true"],math-field')
      if (!inInput && !e.metaKey && !e.ctrlKey && !e.altKey && !palette && !showSettings) {
        if (e.key === '[') { e.preventDefault(); setSt({ left: !st.left }); return }
        if (e.key === ']') { e.preventDefault(); setShowRight((v) => !v); return }
      }
      if (!inInput && e.altKey && !e.metaKey && !e.ctrlKey && !palette && !showSettings) {
        if (e.key.toLowerCase() === 'r') { e.preventDefault(); setView('review'); return }
        const nIdx = '123456789'.indexOf(e.key)
        if (nIdx >= 0 && chapters[nIdx]) { e.preventDefault(); openChapter(chapters[nIdx].id); return }
      }
      if (e.key !== 'Escape' || palette || showSettings || (e.target as HTMLElement)?.closest?.('[contenteditable="true"],math-field')) return
      if (right.kind === 'sheet' || right.kind === 'source') {
        setSheet(null); setRight({ kind: tab })
        requestAnimationFrame(() => { const t = document.querySelector<HTMLElement>('.pane.right .tabs button'); t?.focus() })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [right.kind, tab, palette, showSettings, st.left, chapters, setSt, openChapter])
  // Cmd/Ctrl+K opens quick actions
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const jump = (msgId: number) => {
    setView('chat')
    setTimeout(() => document.getElementById(`m${msgId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const openSource = (d: number, p: number) => { setRight({ kind: 'source', doc: d, page: p }); setShowRight(true); setSt({ left: false }) }
  const make = async (kind: string, request?: string) => {
    if (!doc) return
    setMaking((m) => [...m, kind])
    try {
      const r = await api.studio(doc.id, kind, request)
      refreshSide(doc.id)
      const y = await api.getSheet(r.id)
      setSheet(y); setRight({ kind: 'sheet' }); setShowRight(true)
    } catch (err) {
      setEntries((e) => [...e, { key: k(), kind: 'note', text: `Studio couldn't make that. ${(err as Error).message}` }])
    } finally { setMaking((m) => m.filter((x) => x !== kind)) }
  }
  const cols = st.focus ? '0px minmax(0,1fr) 0px' : `${st.left ? st.leftW + 'px' : '0px'} minmax(0,1fr) ${showRight && view !== 'home' && view !== 'exam' && view !== 'review' ? st.rightW + 'px' : '0px'}`
  const reading = srcs.filter((x) => x.ocr.running)

  /* a brand-new chapter: every PDF you pick together goes into ONE chapter that you name (pre-filled from the
     file names); nothing is guessed per file, so a module never ends up separated from its CTS and solutions */
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null)
  const newChapter = (files: FileList | null) => {
    const list = Array.from(files ?? []).filter((f) => f.name.toLowerCase().endsWith('.pdf'))
    if (list.length) setPendingFiles(list)
  }
  const createChapter = async (files: File[], name: string, subject: string, goal: 'jee' | 'general') => {
    setPendingFiles(null)
    for (const f of files) {
      const t = toast.loading(`Adding ${f.name}`)
      const r = await api.upload(f, undefined, name, subject, goal).catch((e) => { toast.error(`Couldn't add ${f.name}`, { id: t, description: String(e.message) }); return null })
      if (r?.duplicate) {  // the same file was added before: it now belongs to this chapter
        await api.moveDoc(r.id, name, subject, goal).catch(() => null)
        toast(`${f.name} was already in your library`, { id: t, description: `Moved into ${name}.` })
      } else if (r) toast.success(`Added ${f.name}`, { id: t, description: `${subject} · ${name}` })
    }
    refresh(); refreshToday()
    const chs = await api.chapters().catch(() => [] as Chapter[])
    const hit = chs.find((c) => c.chapter === name)
    if (hit) openChapter(hit.id)  // the chapter opens; Sources asks before reading anything with OCR
    else { goHome(); toast(`Added to ${name}`, { description: 'Add its module PDF too, and the chapter appears on your desk.' }) }
  }
  const upload = async (files: FileList | null) => {
    if (!files || !doc) return
    for (const f of Array.from(files).filter((f) => f.name.toLowerCase().endsWith('.pdf'))) {
      const t = toast.loading(`Uploading ${f.name}`)
      const r = await api.upload(f, undefined, doc.chapter ?? undefined, doc.subject ?? undefined).catch(() => null)
      if (r) toast.success(`Added ${f.name}`, { id: t, description: 'Under Sources you can choose whether to read it with OCR.' })
      else toast.error(`Couldn't add ${f.name}`, { id: t })
    }
    refreshSide(doc.id); refresh()
  }

  return (
    <CiteContext.Provider value={openSource}>
    <Toaster position="top-center" richColors closeButton />
    <div className={`app nb ${st.focus ? 'focus' : ''} ${st.grid ? 'grid' : ''} ${st.motion ? '' : 'still'}`} data-theme={st.theme}
      style={{ '--accent': accent, '--read': st.font === 'serif' ? 'var(--serif)' : 'var(--sans)', '--size': st.size + 'px', '--lw': st.left && !st.focus ? st.leftW + 'px' : '0px', '--rw': st.rightW + 'px', gridTemplateColumns: cols } as React.CSSProperties}>
      {pendingFiles && <NewChapterDialog files={pendingFiles} subjects={[...new Set(chapters.map((c) => c.subject).filter((x): x is string => !!x))]} onCancel={() => setPendingFiles(null)} onCreate={(n, sub, gl) => createChapter(pendingFiles, n, sub, gl)} />}
      {palette && <Suspense fallback={null}><Palette chapters={chapters} doc={doc} onClose={() => setPalette(false)}
        onOpen={(id) => openChapter(id)} onHome={() => { setView('home'); refreshToday() }}
        onAgent={(task) => { if (doc) { setView('chat'); startJob(doc.id, task) } }}
        onAsk={(text) => { if (doc) { setView('chat'); say(doc.id, text) } }}
        onStudio={() => { setShowRight(true); setRight({ kind: 'studio' }) }}
        onUpload={() => document.getElementById('srcupload')?.click()}
        onNewChapter={() => document.getElementById('newchapter')?.click()} onTheme={(theme) => setSt({ theme })}
        onJump={(d, m) => { if (d === docId && view === 'chat') jump(m); else { pendingJump.current = m; openChapter(d) } }} /></Suspense>}  {/* inside the themed app, so it uses the app's colours */}
      <input id="newchapter" aria-label="Add chapter PDFs" type="file" accept="application/pdf" multiple hidden onChange={(e) => { newChapter(e.target.files); e.target.value = '' }} />
      {st.theme === 'meadow' && <Meadow />}
      {sideOpen && <div className="side-scrim" onClick={() => setSideOpen(false)} />}
      <button className="side-toggle" aria-label="Toggle chapters sidebar" aria-expanded={sideOpen} aria-controls="chapterpicker-pane" onClick={() => setSideOpen((o) => !o)}><Menu aria-hidden="true" size={18} /></button>

      {!st.focus && (st.left || sideOpen) && (
        <aside id="chapterpicker-pane" className={"pane left" + (sideOpen ? " left-open" : "")}>
          <Resizer side="left" width={st.leftW} onWidth={(w) => setSt({ leftW: w })} />
          <ChapterPicker chapters={chapters} current={view === 'home' ? null : doc} onPick={(id) => openChapter(id)}
            onHome={goHome} />
          {doc && view !== 'home' ? (
            <>
              <div className="panehead"><h3>Sources</h3>
                <label className="icon" title="Add a PDF to this chapter"><Plus aria-hidden="true" size={16} />
                  <input id="srcupload" aria-label="Upload source PDFs" type="file" accept="application/pdf" multiple hidden onChange={(e) => upload(e.target.files)} /></label>
              </div>
              <div className="srclist">
                {srcs.map((x) => {
                  const pct = x.ocr.total ? Math.round((x.ocr.done / x.ocr.total) * 100) : 0
                  const left = x.ocr.total - x.ocr.done, work = left > 0 || x.ocr.upgrade > 0
                  const ocr = (yes: boolean) => api.ocr(x.id, yes).then(() => refreshSide(doc.id)).catch(() => toast.error("Couldn't change reading"))
                  return (
                    <div key={x.id}>
                    <div className={`srcrow ${x.enabled ? '' : 'off'} ${right.kind === 'source' && right.doc === x.id ? 'on' : ''}`}>
                      <button className="srcmain" onClick={() => openSource(x.id, 1)}>
                        <span className={`sic ${x.kind}`}>{x.kind === 'module' ? <BookOpen aria-hidden="true" size={15} /> : x.kind === 'cts' ? <PencilLine aria-hidden="true" size={15} /> : x.kind === 'solution' ? <CheckCheck aria-hidden="true" size={15} /> : <StickyNote aria-hidden="true" size={15} />}</span>
                        <span className="srct"><b>{x.name.replace(/\.pdf$/i, '').replace(/^\d{6,}_/, '')}</b>
                          <small>{x.kind === 'cts' ? 'Practice / CTS' : x.kind === 'solution' ? 'Solutions' : x.kind === 'module' ? 'Module' : 'Notes'} · {x.pages} pages</small>
                          <em className={`stage ${x.ocr.running ? 'busy' : ''}`}>{x.ocr.running ? (pct < 100 ? `Reading pages · ${pct}%` : 'Sharpening the maths…')
                            : left > 0 ? `${left} page${left > 1 ? 's' : ''} not read yet`
                            : x.kind === 'module' && cmap?.building.includes('map') ? (cmap.agent ? 'Agent is planning the chapter…' : 'Mapping concepts…')
                            : x.kind === 'cts' && cmap?.building.includes('bank') ? 'Indexing questions…'
                            : (x as Source & { found?: string }).found ? `Ready · ${(x as Source & { found?: string }).found}` : 'Ready'}</em>
                          {x.ocr.running && pct < 100 && <span className="readbar"><i style={{ width: `${pct}%` }} /></span>}
                        </span>
                      </button>
                      <button className={`tick ${x.enabled ? 'on' : ''}`} title={x.enabled ? 'Used by your teacher' : 'Ignored'}
                        aria-label="Use this source" onClick={() => api.toggleSource(x.id, !x.enabled).then(() => refreshSide(doc.id))}>
                        {x.enabled && <Check aria-hidden="true" size={12} />}
                      </button>
                    </div>
                    {x.ocr.running ? (
                      <div className="ocrask"><span>Gemini is reading the pages.</span><button className="link" onClick={() => ocr(false)}>Stop</button></div>
                    ) : work && x.ocr.choice !== 'no' ? (
                      <div className="ocrask"><span>{left > 0 ? `Read ${left} scanned page${left > 1 ? 's' : ''}?` : `Sharpen the maths on ${x.ocr.upgrade} page${x.ocr.upgrade > 1 ? 's' : ''}?`} Gemini reads the page images, so your Mac stays cool. About a minute.</span>
                        <button className="link" onClick={() => ocr(true)}>Read</button><button className="link" onClick={() => ocr(false)}>Not now</button></div>
                    ) : work ? (
                      <div className="ocrask quiet"><button className="link" onClick={() => ocr(true)}>Read the pages</button></div>
                    ) : null}
                    </div>
                  )
                })}
              </div>
              <p className="srcfoot">{T.sourcesFoot(reading.length)}</p>
              {right.kind === 'sheet' && sideOutline.length > 0 && (
                <nav className="sideoutline" aria-label="Sections in this sheet">
                  <h5>Sections</h5>
                  {sideOutline.map((en) => (
                    <button key={en.id} className={'entry d' + Math.min(en.depth, 3)}
                      onClick={() => window.dispatchEvent(new CustomEvent('fo:jump', { detail: { id: en.id } }))}>
                      <span className="t"><small>{en.text.replace(/\(?`?\[\[[^\]]*\]\]`?\)?/g, '').replace(/`[^`]*`/g, '').trim()}</small></span>
                    </button>
                  ))}
                </nav>
              )}
            </>
          ) : (
            <div className="sidechap">
              <button className="btn newchap" onClick={() => document.getElementById('newchapter')?.click()}><Plus aria-hidden="true" size={15} /> {T.newChapter}</button>
              <h5>{T.pickChapter}</h5>
              {(todayData?.chapters ?? chapters.map((c) => ({ id: c.id, chapter: c.chapter, subject: c.subject, map_total: 0, map_mastered: 0, next: null, due: 0 }))).map((c) => (
                <button key={c.id} className="entry" onClick={() => openChapter(c.id)}>
                  <span className="minring" style={{ '--p': c.map_total ? (c.map_mastered / c.map_total) * 100 : 0, '--c': subjectColor(c.subject) } as React.CSSProperties} />
                  <span className="t">{c.chapter}<small>{c.next ? `Next: ${c.next}` : c.subject}</small></span>
                  {c.due > 0 && <span className="pg due" title="Ideas due for review">{c.due}</span>}
                </button>
              ))}
            </div>
          )}
        </aside>
      )}

      <main className="center">
        <div className="topbar">
          <div className="l">
            <button className={`icon ${st.left ? 'on' : ''}`} title="Sources" aria-label="Toggle sources" onClick={() => setSt({ left: !st.left })}><PanelLeft aria-hidden="true" size={17} /></button>
            {view !== 'home' && <button className="icon" title="Back" aria-label="Back" onClick={back}><ChevronLeft aria-hidden="true" size={18} /></button>}
            <button className={`icon ${view === 'home' ? 'on' : ''}`} title="Home" aria-label="Home" onClick={goHome}><House aria-hidden="true" size={17} /></button>
            <span className="crumb">{view === 'home' ? T.desk : view === 'exam' ? 'Exam' : view === 'review' ? 'Review' : <>
              <button className="crumblink" onClick={goHome}>Home</button><span className="sep">/</span>
              {view === 'mistakes' ? <><button className="crumblink" onClick={() => setView('chat')}>{doc?.chapter}</button><span className="sep">/</span>Mistakes</> : doc?.chapter}</>}</span>
          </div>
          <div className="r">
            <SessionPill goal={goal} streak={streak} onGoal={goHome} />
            <button className="btn newbtn" onClick={() => setPalette(true)} title="Search, new chapter, upload, agent job (Cmd+K)">+ New</button>
            <button className={`icon ${st.focus ? 'on' : ''}`} title="Focus mode" aria-label="Focus mode" onClick={() => setSt({ focus: !st.focus })}><Focus aria-hidden="true" size={17} /></button>
            <button className="icon" title="Settings" aria-label="Settings" onClick={() => setShowSettings((v) => !v)}><Settings2 aria-hidden="true" size={17} /></button>
            {view !== 'home' && view !== 'exam' && view !== 'review' && <button className={`icon ${showRight ? 'on' : ''}`} title="Notebook" aria-label="Toggle notebook" onClick={() => setShowRight((v) => !v)}><PanelRight aria-hidden="true" size={17} /></button>}
          </div>
        </div>
        <AnimatePresence>{showSettings && <SettingsSheet st={st} setSt={setSt} onClose={() => setShowSettings(false)} />}</AnimatePresence>

        {view !== 'chat' && <div className="scroll">
          {view === 'home' && (
            <Today data={todayData} goal={goal} onGoal={setGoal} onOpen={(id) => openChapter(id)} onUploaded={() => { refresh(); refreshToday() }}
              onReview={() => setView('review')}
              onAsk={(id, text) => { pendingAsk.current = text; if (id === docId) { setView('chat'); say(id, text); pendingAsk.current = null } else openChapter(id) }}
              onExam={async (ids) => {
                const ex = await api.makeExam(ids, 10, 20).catch((err) => ({ error: String(err.message) }) as never)
                if ((ex as { error?: string }).error) { alert((ex as { error?: string }).error); return }
                setExam(ex as never); setView('exam')
              }} />
          )}
          {view === 'review' && (
            <Suspense fallback={null}><Review onExit={() => { setView('home'); refreshToday() }}
              onDiscuss={(id, text) => { pendingAsk.current = text; openChapter(id) }} /></Suspense>
          )}
          {view === 'exam' && exam && (
            <ExamView exam={exam} onExit={() => { setExam(null); setView('home'); refreshToday() }}
              onDiscuss={(id, text) => { pendingAsk.current = text; setExam(null); openChapter(id) }} />
          )}
          {view === 'mistakes' && docId != null && <div className="convo"><button className="link" onClick={() => setView('chat')}>Back to the lesson</button><MistakesView docId={docId} /></div>}
        </div>}
        {view === 'chat' && doc && stageMode && (
          <Suspense fallback={null}><StageMode
            docId={doc.id}
            chapter={doc.chapter ?? doc.name}
            entries={entries}
            busy={busy}
            prepared={prepared?.doc_id === doc.id ? prepared : null}
            onSend={(text, opts) => { if (!busy) say(doc.id, text, undefined, null, opts) }}
            onReloadMessages={() => reloadMessages(doc.id)}
            onExitStage={() => setStageMode(false)}
          /></Suspense>
        )}
        {view === 'chat' && doc && !stageMode && (
          <ChatThread entries={entries} busy={busy} onSend={send} onCancel={() => abortRef.current?.abort()}
            images={images} setImages={setImages} agentMode={agentMode} setAgentMode={setAgentMode} docId={doc.id}
            confidence={confidence} setConfidence={setConfidence} awaiting={awaiting && !busy}
            ctx={{ chapter: doc.chapter, concept: now?.concept, cts: srcs.find((x) => x.kind === 'cts')?.name.replace(/\.pdf$/i, '').replace(/^\d{6,}_/, '') ?? null }}
            onSaved={() => refreshSide(doc.id)}
            onRepaired={(key, text) => setEntries((e) => e.map((x) => (x.key === key && x.kind === 'teacher' ? { ...x, text } : x)))}
            onAnswer={(t, c) => { if (!busy) { say(doc.id, t, images, c); setImages([]) } }}
            onOpenSheet={(id) => api.getSheet(id).then((x) => { setSheet(x); setRight({ kind: 'sheet' }); setShowRight(true) })}
            header={<header className="chhead"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span>{doc.subject}</span><button type="button" className="v2-pill-btn" onClick={() => setStageMode(true)}>Interactive stage</button></div><h1>{doc.chapter}</h1>{now && <NowCard now={now} />}</header>} />
        )}
        {view === 'chat' && !doc && chapters.length > 0 && (
          <div className="convo">
            <div className="emptychat">
              <BookOpen aria-hidden="true" size={22} />
              <p><b>No chapter open yet.</b></p>
              <p>Pick a chapter from the shelf on the left, or drop a PDF on the desk to build one.</p>
              <button className="btn primary" onClick={goHome}>Back to my desk</button>
            </div>
          </div>
        )}
      </main>

      {showRight && view !== 'home' && view !== 'exam' && view !== 'review' && !st.focus && (
        right.kind === 'sheet' && sheet ? (
          <aside className="pane right">
            <Resizer side="right" width={st.rightW} onWidth={(w) => setSt({ rightW: w })} />
            <ArtifactView sheet={sheet} onClose={closeArtifact}
              onSaved={(x) => { setSheet(x); if (docId) refreshSide(docId) }}
              onDeleted={() => { setEntries((es) => es.filter((x) => !(x.kind === 'sheet' && x.id === sheet.id))); closeArtifact(); if (docId) refreshSide(docId) }} />
          </aside>
        ) : right.kind === 'source' ? (
          <SourceViewer src={srcs.find((x) => x.id === right.doc)} page={right.page}
            onPage={(p) => setRight({ kind: 'source', doc: right.doc, page: p })} onClose={closeArtifact}
            onAsk={(t) => send(t)} />
        ) : (
          <aside className="pane right">
            <Resizer side="right" width={st.rightW} onWidth={(w) => setSt({ rightW: w })} />
            <div className="tabs">
              <button className={right.kind === 'notebook' ? 'on' : ''} onClick={() => { setTab('notebook'); setRight({ kind: 'notebook' }) }}>Notebook</button>
              <button className={right.kind === 'studio' ? 'on' : ''} onClick={() => { setTab('studio'); setRight({ kind: 'studio' }) }}>Studio</button>
              <button className="icon tabclose" title="Hide this panel" aria-label="Hide panel" onClick={() => setShowRight(false)}><X aria-hidden="true" size={15} /></button>
            </div>
            {right.kind === 'studio' ? (
              <StudioPanel items={sheets} making={making} onOpen={(id) => api.getSheet(id).then((y) => { setSheet(y); setRight({ kind: 'sheet' }) })}
                onMake={make} />
            ) : (
            <div className="nbody">
              <h5>Chapter map{cmap?.building.length ? ' · building…' : ''}{ledger?.total ? ` · ${ledger.taught}/${ledger.total} ideas taught` : ''}</h5>
              {cmap?.agent && <div className="agentlive" title="Background work is done by an agent that reads everything and checks its own output">
                <Bot aria-hidden="true" size={13} /><span><b>Agent</b> {cmap.agent.task}</span><em>{cmap.agent.step}</em></div>}
              {!cmap?.concepts.length && <p className="empty">{T.mapBuilding}{reading.length ? ` ${Math.round(reading.reduce((a, x) => a + x.ocr.done / x.ocr.total, 0) / reading.length * 100)}% read so far.` : ''}</p>}
              <div className="cmap">
                {cmap?.concepts.map((c) => {
                  const ideas = ledger?.concepts[c.name] ?? []
                  const done = ideas.filter((i) => i.status !== 'todo').length
                  return (
                  <div key={c.id} className="cwrap">
                  <div className="crow">
                  <button className={`cnode ${c.status}`} title={c.traps.join(' · ')}
                    onClick={() => send(`Let's do "${c.name}" now.`)}>
                    <span className="cdot" />
                    <span className="t">{c.name}<small>{c.status === 'new' ? `p${c.page_from}–${c.page_to}` : c.phase || c.status}{c.weight === 'high' ? ' · high weight' : ''}{c.questions ? ` · ${c.questions} CTS` : ''}{ideas.length ? ` · ${done}/${ideas.length} taught` : ''}</small></span>
                  </button>
                  {ideas.length > 0 && <button className="icon cexp" aria-label="What's taught and what's left" title="What's taught and what's left"
                    onClick={() => setOpenC(openC === c.name ? null : c.name)}><ChevronDown aria-hidden="true" size={15} style={{ transform: openC === c.name ? 'rotate(180deg)' : undefined }} /></button>}
                  </div>
                  {openC === c.name && <ul className="ideas">
                    {ideas.map((i) => <li key={i.id} className={i.status} title={i.status === 'todo' ? 'Not taught yet' : i.status === 'taught' ? 'Taught' : 'Taught, and you used it yourself'}>
                      <span className="mk">{i.status === 'todo' ? '' : <Check aria-hidden="true" size={11} />}</span>
                      <span><b>{i.name}</b><Md inline>{i.statement}</Md></span></li>)}
                  </ul>}
                  </div>)
                })}
              </div>
              <h5>What we covered</h5>
              {!covered?.topics.length && <p className="empty">{T.coveredEmpty}</p>}
              {covered?.topics.map((t) => (
                <button key={t.concept} className="entry topic" onClick={() => jump(t.msg_id)} title={t.summary}>
                  <span className="dot" style={{ background: masteryColor(t.mastery) }} />
                  <span className="t">{t.concept}<small>{t.summary}</small></span>
                </button>
              ))}
              <h5>Documents</h5>
              {sheets.length === 0 && <div className="empty">{T.docsEmpty}<div className="emptyacts">{[['formula', 'Formula sheet'], ['mindmap', 'Mind map'], ['flashcards', 'Flashcards']].map(([kd, lb]) => <button key={kd} className="btn" disabled={making.includes(kd)} onClick={() => make(kd)}>{making.includes(kd) ? 'Making…' : lb}</button>)}</div></div>}
              {sheets.map((x) => (
                <button key={x.id} className="entry" onClick={() => api.getSheet(x.id).then((y) => { setSheet(y); setRight({ kind: 'sheet' }) })}>
                  <FileText aria-hidden="true" size={14} className="ic" /><span className="t">{x.title}</span>
                </button>
              ))}
              <h5>Review</h5>
              <p className="empty">{T.reviewLine(covered?.due ?? 0)}</p>
              {(covered?.due ?? 0) > 0 && <button className="btn" onClick={() => setView('review')}>Review now</button>}
              <button className="link" onClick={() => setView('mistakes')}>Open mistake notebook</button>
            </div>
            )}
          </aside>
        )
      )}
    </div>
    </CiteContext.Provider>
  )
}

/** What you are learning right now, pinned above the lesson. */
function NowCard({ now }: { now: NowLearning }) {
  return (
    <div className="nowcard">
      <small>Now learning · {now.concept}{now.total ? ` · ${now.taught}/${now.total} ideas` : ''}</small>
      {now.idea && <div className="nowidea"><b>{now.idea.name}</b>{now.idea.status !== 'todo' && <Md inline>{now.idea.statement}</Md>}
        <span className={`nowst ${now.idea.status}`}>{now.idea.status === 'todo' ? 'up next' : now.idea.status === 'taught' ? 'taught' : 'you have used it'}</span></div>}
      {now.total > 0 && <span className="nowbar"><i style={{ width: `${(now.taught / now.total) * 100}%` }} /></span>}
    </div>
  )
}

/** A quiet landscape behind the glass: soft hills, morning light, one hill sways very slowly. */
function Meadow() {
  return (
    <div className="meadow" aria-hidden>
      <div className="aurora a1" />
      <div className="aurora a2" />
    </div>
  )
}

function ChapterPicker({ chapters, current, onPick, onHome }: { chapters: Chapter[]; current: Doc | null; onPick: (id: number) => void; onHome: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="picker">
      <button className="pickbtn" onClick={() => setOpen((v) => !v)}>
        <span className="brandic"><Sprout aria-hidden="true" size={15} /></span>
        <span>{current ? current.chapter : T.desk}</span>
        <ChevronDown aria-hidden="true" size={15} className={open ? 'flip' : ''} />
      </button>
      {open && (
        <div className="picklist">
          <button onClick={() => { setOpen(false); onHome() }}>{T.desk}</button>
          {chapters.map((c) => (
            <button key={c.id} className={current?.id === c.id ? 'on' : ''} onClick={() => { setOpen(false); onPick(c.id) }}>
              <span className="dot" style={{ background: subjectColor(c.subject) }} />{c.chapter}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function SourceViewer({ src, page, onPage, onClose, onAsk }: {
  src: Source | undefined; page: number; onPage: (p: number) => void; onClose: () => void; onAsk: (t: string) => void
}) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation(); setFull(false)
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [full])
  if (!src) return <aside className="pane right"><div className="panehead"><button className="icon" aria-label="Close source viewer" onClick={onClose}><X aria-hidden="true" size={16} /></button></div></aside>
  const p = Math.min(Math.max(1, page), src.pages)
  return (
    <aside className={"pane right viewer" + (full ? " full" : "")}>
      <div className="panehead">
        <button className="icon" aria-label="Back to notebook" onClick={onClose}><ChevronLeft aria-hidden="true" size={17} /></button>
        <h3 title={src.name}>{src.name.replace(/\.pdf$/i, '').replace(/^\d{6,}_/, '')}</h3>
        <button className="icon" style={{ marginLeft: 'auto' }} aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} onClick={() => setFull((v) => !v)}>{full ? <Minimize2 aria-hidden="true" size={16} /> : <Maximize2 aria-hidden="true" size={16} />}</button>
      </div>
      <div className="vbody">
        <img key={`${src.id}-${p}`} src={`/api/doc/${src.id}/page/${p}/image`} alt={`page ${p}`} />
      </div>
      <div className="vnav">
        <button className="icon" disabled={p <= 1} onClick={() => onPage(p - 1)} aria-label="Previous page"><ChevronLeft aria-hidden="true" size={16} /></button>
        <span>Page {p} of {src.pages}</span>
        <button className="icon" disabled={p >= src.pages} onClick={() => onPage(p + 1)} aria-label="Next page"><ChevronRight aria-hidden="true" size={16} /></button>
        <button className="btn quiet" onClick={() => onAsk(`Teach me what's on page ${p} of ${src.name.replace(/\.pdf$/i, '')} [[${src.id}:${p}]]`)}>Teach me this page</button>
      </div>
    </aside>
  )
}

function Resizer({ side, width, onWidth }: { side: 'left' | 'right'; width: number; onWidth: (w: number) => void }) {
  const start = (e: React.PointerEvent) => {
    const x0 = e.clientX
    const w0 = width
    const move = (ev: PointerEvent) => onWidth(Math.round(Math.min(620, Math.max(220, w0 + (side === 'left' ? 1 : -1) * (ev.clientX - x0)))))
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing') }
    document.body.classList.add('resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return <div className={`resizer ${side}`} onPointerDown={start} title="Drag to resize" />
}

function ArtifactView({ sheet, onClose, onSaved, onDeleted }: { sheet: Sheet; onClose: () => void; onSaved: (s: Sheet) => void; onDeleted: () => void }) {
  let data: { cards?: { front: string; back: string }[]; questions?: { q: string; options: string[]; answer: number; explain: string }[]; root?: never } | null = null
  if (['flashcards', 'quiz', 'mindmap'].includes(sheet.kind)) { try { data = JSON.parse(sheet.markdown) } catch { data = null } }
  if (sheet.kind === 'flashcards' && data?.cards) return <Flashcards title={sheet.title} cards={data.cards} onClose={onClose} />
  if (sheet.kind === 'quiz' && data?.questions) return <Quiz title={sheet.title} questions={data.questions} onClose={onClose} />
  if (sheet.kind === 'mindmap' && data?.root) return <MindMap title={sheet.title} root={data.root} onClose={onClose} />
  return <SheetPane key={sheet.id} sheet={sheet} updating={false} onClose={onClose} onSaved={onSaved} onRefreshed={() => {}} onDeleted={onDeleted} />
}

function Seg<T extends string | boolean>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, label]) => <button key={String(v)} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  )
}

/** Everything is adjustable: how the teacher teaches, how it looks, how it moves. */
function SettingsSheet({ st, setSt, onClose }: { st: Settings; setSt: (p: Partial<Settings>) => void; onClose: () => void }) {
  const [cfg, setCfg] = useState<TeacherCfg | null>(null)
  useEffect(() => { api.getCfg().then(setCfg).catch(() => {}) }, [])
  const put = (p: Partial<TeacherCfg>) => { setCfg((c) => (c ? { ...c, ...p } : c)); api.putCfg(p).then(setCfg).catch(() => {}) }
  return (
    <>
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="settingsheet" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}>
        <div className="panehead"><h3>Settings</h3><button className="icon" onClick={onClose} aria-label="Close"><X aria-hidden="true" size={16} /></button></div>
        <div className="sbody">
          <h4>Your teacher</h4>
          {cfg ? (
            <>
              <label>Reply speed<Seg value={cfg.speed} options={[['fast', 'Fast'], ['balanced', 'Balanced'], ['deep', 'Deep']]} onChange={(v) => put({ speed: v })} /></label>
              <p className="hintline">{T.speedHint}</p>
              <label>Explanations<Seg value={cfg.length} options={[['short', 'Short'], ['normal', 'Normal'], ['detailed', 'Detailed']]} onChange={(v) => put({ length: v })} /></label>
              <label>Personality<Seg value={cfg.tone} options={[['calm', 'Calm'], ['friendly', 'Friendly'], ['playful', 'Playful']]} onChange={(v) => put({ tone: v })} /></label>
              <label>Language<Seg value={cfg.language} options={[['English', 'English'], ['Hinglish', 'Hinglish']]} onChange={(v) => put({ language: v })} /></label>
              <label>Aim for<Seg value={cfg.level} options={[['Boards', 'Boards'], ['JEE Main', 'JEE Main'], ['JEE Advanced', 'Advanced']]} onChange={(v) => put({ level: v })} /></label>
              <label>Questions<Seg value={cfg.questions} options={[['rare', 'Fewer'], ['balanced', 'Balanced'], ['often', 'Lots']]} onChange={(v) => put({ questions: v })} /></label>
              <label>Emoji<Seg value={cfg.emoji} options={[[false, 'Off'], [true, 'On']]} onChange={(v) => put({ emoji: v })} /></label>
            </>
          ) : <p className="hintline">Loading…</p>}
          <h4>Look</h4>
          <label>Theme<Seg value={st.theme} options={[['meadow', 'Meadow'], ['calm', 'Calm'], ['dark', 'Dark']]} onChange={(v) => setSt({ theme: v })} /></label>
          <label>Reading font<Seg value={st.font} options={[['serif', 'Serif'], ['sans', 'Sans']]} onChange={(v) => setSt({ font: v })} /></label>
          <label>Text size <b>{st.size}px</b><input type="range" min={15} max={24} value={st.size} onChange={(e) => setSt({ size: +e.target.value })} /></label>
          <label>Accent
            <div className="swatches">
              <button className={st.accent === 'auto' ? 'on auto' : 'auto'} onClick={() => setSt({ accent: 'auto' })}>By subject</button>
              {['#2f7d4f', '#3f6f9a', '#a0742a', '#7a5c8e', '#2e6b5e', '#1f2a22'].map((c) => (
                <button key={c} className={st.accent === c ? 'on' : ''} style={{ background: c }} onClick={() => setSt({ accent: c })} aria-label={c} />
              ))}
            </div></label>
          <label>Graph paper<Seg value={st.grid} options={[[false, 'Off'], [true, 'On']]} onChange={(v) => setSt({ grid: v })} /></label>
          <h4>Motion</h4>
          <label>Animations<Seg value={st.motion} options={[[true, 'On'], [false, 'Off']]} onChange={(v) => setSt({ motion: v })} /></label>
          <label>Celebrate right answers<Seg value={st.celebrate} options={[[true, 'On'], [false, 'Off']]} onChange={(v) => setSt({ celebrate: v })} /></label>
          <h4>Layout</h4>
          <label>Sources pane<Seg value={st.left} options={[[true, 'Show'], [false, 'Hide']]} onChange={(v) => setSt({ left: v })} /></label>
          <p className="hintline">{T.resizeHint}</p>
        </div>
      </motion.div>
    </>
  )
}

/** Name the new chapter: every PDF picked together goes into it. Any subject: JEE, or anything you want to learn. */
function NewChapterDialog({ files, subjects, onCancel, onCreate }: {
  files: File[]; subjects: string[]; onCancel: () => void; onCreate: (name: string, subject: string, goal: 'jee' | 'general') => void
}) {
  const clean = (f: string) => f.replace(/\.pdf$/i, '').replace(/^\d{6,}_/, '').replace(/[_\-.]+/g, ' ')
    .replace(/\b(module|cts|workbook|wb\s*\d*\w?|solutions?|sol|part\s*\w|chapter\s*\d*|\d+[a-z]?|class test|sheet|notes|slides?|lecture\s*\d*)\b/gi, '').replace(/\s+/g, ' ').trim()
  const fallback = files.map((f) => clean(f.name)).filter(Boolean).sort((a, b) => a.length - b.length)[0] ?? ''
  const [name, setName] = useState(fallback.replace(/\b\w/g, (c) => c.toUpperCase()))
  const [subject, setSubject] = useState('')
  const [goal, setGoal] = useState<'jee' | 'general' | null>(null)  // null: follow the subject
  const touched = useRef(false)
  useEffect(() => {
    api.guess(files.map((f) => f.name)).then((g) => { if (!touched.current && g.chapter) { setName(g.chapter); if (g.subject) setSubject(g.subject) } }).catch(() => {})
  }, [files])
  const jeeSubject = /^(maths|mathematics|physics|chemistry)$/i.test(subject.trim())
  const g = goal ?? (jeeSubject ? 'jee' : 'general')
  const chips = [...new Set(['Maths', 'Physics', 'Chemistry', ...subjects])]
  const ok = name.trim() && subject.trim()
  const go = () => { if (ok) onCreate(name.trim(), subject.trim(), g) }
  return (
    <div className="palscrim" onClick={onCancel}>
      <div className="ncdlg" onClick={(e) => e.stopPropagation()}>
        <h3>New chapter</h3>
        <ul className="ncfiles">{files.map((f) => <li key={f.name}><FileText aria-hidden="true" size={13} /> {f.name}</li>)}</ul>
        <label>Chapter or topic
          <input autoFocus value={name} onChange={(e) => { touched.current = true; setName(e.target.value) }}
            onKeyDown={(e) => { if (e.key === 'Enter') go() }} placeholder="e.g. Ionic Equilibrium, Process Scheduling, Transformers" />
        </label>
        <label>Subject
          <input value={subject} onChange={(e) => setSubject(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go() }}
            placeholder="Anything: Physics, Operating Systems, Machine Learning…" list="nc-subjects" />
        </label>
        <div className="ncsub">{chips.map((sbj) => (
          <button key={sbj} className={subject === sbj ? 'on' : ''} style={{ '--c': subjectColor(sbj) } as React.CSSProperties} onClick={() => setSubject(sbj)}>{sbj}</button>
        ))}</div>
        <div className="ncgoal">
          <span>What is it for?</span>
          <button className={g === 'jee' ? 'on' : ''} onClick={() => setGoal('jee')}>JEE prep</button>
          <button className={g === 'general' ? 'on' : ''} onClick={() => setGoal('general')}>Just learning it</button>
        </div>
        <p className="muted small">All {files.length} PDF{files.length > 1 ? 's' : ''} go into this one chapter. {g === 'jee'
          ? 'Taught for JEE Main and Advanced: JEE-style questions, marking and traps.'
          : `Taught like a great ${subject.trim() || 'subject'} teacher would: intuition, visuals, worked examples, then practice.`}</p>
        <div className="ncacts"><button className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn primary" disabled={!ok} onClick={go}>Add chapter</button></div>
      </div>
    </div>
  )
}
