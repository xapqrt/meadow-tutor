import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, BookOpen, Download, FileText, Maximize2, Minimize2, Pencil, Plus, Printer, RefreshCw, Trash2, TriangleAlert, X } from 'lucide-react'
import { api } from './api'
import type { Chapter, Doc, MistakeList, Notebook, Sheet } from './types'
import { Md } from './Md'
import { Reader } from './Reader'
const DocEditor = lazy(() => import('./Editor').then((m) => ({ default: m.DocEditor })))

import { SUBJECTS, T } from './copy'
export const SUBJECT_ACCENT = SUBJECTS

const ago = (ts: number | null) => {
  if (!ts) return 'Not started'
  const d = Math.floor((Date.now() / 1000 - ts) / 86400)
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`
}
export const masteryColor = (p: number | null) => (p == null ? 'var(--line-strong)' : p >= 0.95 ? 'var(--ok)' : p >= 0.6 ? 'var(--warn)' : 'var(--bad)')

/** What the studio call made, in words the student used to ask for it. */
const KIND_LABEL: Record<string, string> = {
  guide: 'Study guide', formula: 'Formula sheet', mindmap: 'Mind map',
  flashcards: 'Flashcards', quiz: 'Quiz', custom: 'Made for you',
}

/* ---------- chapters menu (the start screen) ---------- */
export function Home({ chapters, onResume, onUploaded, goalSlot }: {
  chapters: Chapter[]; onResume: (id: number, view?: 'mistakes') => void; onUploaded: () => void; goalSlot: React.ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.name.toLowerCase().endsWith('.pdf'))
    if (!list.length) return
    setBusy(true)
    for (const f of list) { try { await api.upload(f) } catch { /* shown by empty state */ } }
    setBusy(false)
    onUploaded()
  }
  const bySubject = useMemo(() => {
    const m = new Map<string, Chapter[]>()
    for (const c of chapters) m.set(c.subject ?? 'Other', [...(m.get(c.subject ?? 'Other') ?? []), c])
    return [...m.entries()]
  }, [chapters])

  return (
    <div className="home" onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files) }}>
      <header className="homehead">
        <h1>Study desk</h1>
        <p className="muted">Pick a chapter to resume, or add a new module.</p>
      </header>
      <div className="homegrid">
        <div className="chlist">
          {bySubject.map(([subject, cs]) => (
            <div key={subject} className="subj" style={{ '--c': SUBJECT_ACCENT[subject] ?? '#667085' } as React.CSSProperties}>
              <h3>{subject}</h3>
              {cs.map((c) => (
                <div key={c.id} className="chrow">
                  <button className="chmain" onClick={() => onResume(c.id)}>
                    <span className="spine" />
                    <span className="chname">{c.chapter}</span>
                    <span className="chmeta">
                      {c.concepts === 0 ? 'Not started' : `${c.concepts} concept${c.concepts > 1 ? 's' : ''} · ${ago(c.last)}`}
                    </span>
                    <span className="bar"><i style={{ width: `${Math.max(2, Math.round(c.progress * 100))}%` }} /></span>
                    <span className="go">{c.concepts === 0 ? 'Start' : 'Resume'} <ArrowRight aria-hidden="true" size={15} /></span>
                  </button>
                  {c.mistakes > 0 && (
                    <button className="chip" onClick={() => onResume(c.id, 'mistakes')}><TriangleAlert aria-hidden="true" size={13} /> {c.mistakes}</button>
                  )}
                </div>
              ))}
            </div>
          ))}
          <button className={`newch ${drag ? 'drag' : ''}`} onClick={() => input.current?.click()}>
            <Plus aria-hidden="true" size={18} />
            <span><b>{busy ? 'Adding…' : drag ? 'Drop to add' : 'New chapter'}</b><small>Drop a module, CTS or solutions PDF. I sort it by subject and chapter.</small></span>
          </button>
          <input ref={input} aria-label="Upload PDFs" type="file" accept="application/pdf" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
        </div>
        <aside className="homeside">{goalSlot}</aside>
      </div>
    </div>
  )
}

/* ---------- left rail: the notebook ---------- */
export function Sidebar({ docs, docId, chapterName, nb, onHome, onUploaded, onSheet, onLesson, onMistakes, sheetId, view, chapters, onOpenChapter }: {
  chapters: Chapter[]; onOpenChapter: (id: number) => void
  docs: Doc[]; docId: number | null; chapterName: string | null; nb: Notebook | null
  onHome: () => void; onUploaded: () => void; onSheet: (id: number) => void; onLesson: (id: number) => void
  onMistakes: () => void; sheetId: number | null; view: string
}) {
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(0)
  const [srcOpen, setSrcOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const current = docs.find((d) => d.id === docId)
  const sources = docs.filter((d) => current && d.chapter === current.chapter)

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.name.toLowerCase().endsWith('.pdf'))
    setBusy((b) => b + list.length)
    for (const f of list) { try { await api.upload(f, undefined, current?.chapter ?? undefined, current?.subject ?? undefined) } finally { setBusy((b) => b - 1) } }
    onUploaded()
  }
  const byDay = useMemo(() => {
    const m = new Map<string, NonNullable<Notebook>['lessons']>()
    for (const l of [...(nb?.lessons ?? [])].reverse()) { const d = ago(l.ts); m.set(d, [...(m.get(d) ?? []), l]) }
    return [...m.entries()]
  }, [nb])
  const accent = SUBJECT_ACCENT[current?.subject ?? ''] ?? 'var(--accent)'

  return (
    <aside className={`side ${drag ? 'drag' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files) }}>
      <button className="brand" onClick={onHome}><BookOpen aria-hidden="true" size={18} /> Study desk</button>
      {chapterName && (
        <div className="curchap" style={{ '--c': accent } as React.CSSProperties}>
          <span className="spine" /><div><small>{current?.subject}</small><strong>{chapterName}</strong></div>
        </div>
      )}
      <nav>
        {!current && (
          <>
            <h5>Chapters</h5>
            {chapters.length === 0 && <p className="empty">No chapters yet. Drop a PDF anywhere on this panel to start.</p>}
            {chapters.map((c) => (
              <button key={c.id} className="entry" onClick={() => onOpenChapter(c.id)}>
                <span className="dot" style={{ background: SUBJECT_ACCENT[c.subject ?? ''] ?? 'var(--line-strong)' }} />
                <span className="t">{c.chapter}</span>
                <span className="pg">{Math.round(c.progress * 100)}%</span>
              </button>
            ))}
          </>
        )}
        {current && (
          <>
            <h5>Notebook</h5>
            {byDay.length === 0 && <p className="empty">Concepts you learn show up here. Tap one to jump back.</p>}
            {byDay.map(([day, ls]) => (
              <div key={day} className="day">
                <div className="dayname">{day}</div>
                {ls.map((l) => (
                  <button key={l.id} className="entry" onClick={() => onLesson(l.id)}>
                    <span className="dot" style={{ background: masteryColor(l.mastery) }} title={l.mastery == null ? 'Not checked yet' : `Mastery ${Math.round(l.mastery * 100)}%`} />
                    <span className="t">{l.concept}</span>
                    <span className="pg">p{l.start}–{l.end}</span>
                  </button>
                ))}
              </div>
            ))}

            <h5>Documents</h5>
            {(nb?.sheets.length ?? 0) === 0 && <p className="empty">Ask for “a formula sheet for CTS 1” and it lands here.</p>}
            {nb?.sheets.map((s) => (
              <button key={s.id} className={`entry doc ${sheetId === s.id ? 'on' : ''}`} onClick={() => onSheet(s.id)}>
                <FileText aria-hidden="true" size={15} /><span className="t">{s.title}</span>
                {nb.updating.includes(s.id) && <RefreshCw aria-hidden="true" size={12} className="spin" />}
              </button>
            ))}

            <h5>Review</h5>
            <button className={`entry ${view === 'mistakes' ? 'on' : ''}`} onClick={onMistakes}>
              <TriangleAlert aria-hidden="true" size={15} /><span className="t">Mistake notebook</span><span className="pg">{nb?.mistakes ?? 0}</span>
            </button>
          </>
        )}
        {current && <button className="srctoggle" onClick={() => setSrcOpen((v) => !v)}>Sources {srcOpen ? '–' : '+'}</button>}
        {current && srcOpen && (
          <div className="sources">
            {sources.map((d) => <div key={d.id} className="src"><span className={`kind ${d.kind}`}>{d.kind}</span>{d.name.replace(/\.pdf$/i, '')}
              {d.ocr.done < d.ocr.total && <em> {Math.round((d.ocr.done / d.ocr.total) * 100)}%</em>}</div>)}
            <button className="btn quiet" onClick={() => input.current?.click()}>
              <Plus aria-hidden="true" size={14} /> {busy ? `Adding ${busy}…` : drag ? 'Drop PDFs' : 'Add PDFs to this chapter'}
            </button>
          </div>
        )}
        <input ref={input} aria-label="Upload PDFs" type="file" accept="application/pdf" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
      </nav>
    </aside>
  )
}

/* ---------- mistake notebook ---------- */
export function MistakesView({ docId }: { docId: number }) {
  const [data, setData] = useState<MistakeList | null>(null)
  const [tag, setTag] = useState<string | null>(null)
  useEffect(() => { api.mistakes(docId).then(setData).catch(() => setData({ items: [], by_tag: {} })) }, [docId])
  if (!data) return null
  const items = data.items.filter((m) => !tag || (m.tag || 'Untagged') === tag)
  return (
    <div className="mview">
      <h1>Mistake notebook</h1>
      <p className="muted">{T.mistakesIntro}</p>
      <div className="tags">
        <button className={!tag ? 'on' : ''} onClick={() => setTag(null)}>All <b>{data.items.length}</b></button>
        {Object.entries(data.by_tag).map(([t, n]) => <button key={t} className={tag === t ? 'on' : ''} onClick={() => setTag(t)}>{t} <b>{n}</b></button>)}
      </div>
      {items.length === 0 && <p className="empty">Nothing here. Mistakes you make in checks are saved automatically.</p>}
      {items.map((m) => (
        <article key={m.id} className="mist">
          <header><span className="tagpill">{m.tag || 'Untagged'}</span><span className="muted">{m.concept} · {ago(m.ts)}{m.confidence ? ` · you said ${m.confidence.toLowerCase()}` : ''}</span></header>
          <Md>{m.question}</Md>
          <p className="yours"><b>You wrote:</b> {m.student}</p>
        </article>
      ))}
    </div>
  )
}

/* ---------- published document viewer / editor ---------- */
export function SheetPane({ sheet, updating, onClose, onSaved, onDeleted, onRefreshed }: {
  sheet: Sheet; updating: boolean; onClose: () => void; onSaved: (s: Sheet) => void; onDeleted: () => void; onRefreshed: () => void
}) {
  const [edit, setEdit] = useState(false)
  const [full, setFull] = useState(false)
  const [md, setMd] = useState(sheet.markdown)
  const [title, setTitle] = useState(sheet.title)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => { setMd(sheet.markdown); setTitle(sheet.title) }, [sheet.markdown, sheet.title])
  useEffect(() => {
    if (!full) return
    // Escape leaves full screen and stops there: the app-level handler would otherwise close the sheet too.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation(); setFull(false)
    }
    document.addEventListener('keydown', esc)
    document.body.classList.add('sheetfull')
    return () => { document.removeEventListener('keydown', esc); document.body.classList.remove('sheetfull') }
  }, [full])

  const save = async () => { await api.putSheet(sheet.id, { title, markdown: md }); onSaved({ ...sheet, title, markdown: md }); setEdit(false) }
  const download = () => {
    const blob = new Blob([`# ${sheet.title}\n\n${sheet.markdown}`], { type: 'text/markdown' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${sheet.title.replace(/[^\w]+/g, '-').toLowerCase()}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <aside className={"sheetpane" + (full ? " full" : "")}>
      <div className="sheethead">
        <div className="sheettop">
          <span className="sheetkind">{KIND_LABEL[sheet.kind] ?? 'Study sheet'}</span>
          {edit ? <input className="titlein" value={title} onChange={(e) => setTitle(e.target.value)} /> : <h2 title={sheet.title}>{sheet.title}</h2>}
        </div>
        <div className="acts">
          {edit ? (
            <><button className="btn" onClick={save}>Save</button><button className="icon" aria-label="Cancel" onClick={() => setEdit(false)}><X aria-hidden="true" size={16} /></button></>
          ) : (
            <>
              <button className="icon" title="Update with what you've learned" aria-label="Update" onClick={async () => { await api.updateSheet(sheet.id); onRefreshed() }}>
                <RefreshCw aria-hidden="true" size={15} className={updating ? 'spin' : ''} /></button>
              <button className="icon" title="Edit" aria-label="Edit" onClick={() => setEdit(true)}><Pencil aria-hidden="true" size={15} /></button>
              <button className="icon" title="Download Markdown" aria-label="Download Markdown" onClick={download}><Download aria-hidden="true" size={15} /></button>
              <button className="icon" title="Print or save as PDF" aria-label="Print" onClick={() => window.print()}><Printer aria-hidden="true" size={15} /></button>
              <button className="icon" title={full ? 'Exit full screen' : 'Full screen'} aria-label={full ? 'Exit full screen' : 'Full screen'} aria-pressed={full} onClick={() => setFull((v) => !v)}>{full ? <Minimize2 aria-hidden="true" size={15} /> : <Maximize2 aria-hidden="true" size={15} />}</button>
              {confirm
                ? <button className="btn danger" onClick={async () => { await api.delSheet(sheet.id); onDeleted() }}>Delete?</button>
                : <button className="icon" title="Delete" aria-label="Delete" onClick={() => { setConfirm(true); setTimeout(() => setConfirm(false), 3000) }}><Trash2 aria-hidden="true" size={15} /></button>}
              <button className="icon" aria-label="Close" onClick={onClose}><X aria-hidden="true" size={16} /></button>
            </>
          )}
        </div>
      </div>
      {edit
        ? <div className="sheetbody"><p className="muted small">Maths shows as LaTeX while editing; it renders again when you save.</p><Suspense fallback={<p className="muted small">Loading editor…</p>}><DocEditor markdown={sheet.markdown} onChange={setMd} /></Suspense></div>
        : <Reader id={sheet.id} title={sheet.title} markdown={sheet.markdown} full={full} />}
    </aside>
  )
}

export function SheetCard({ title, onOpen }: { title: string; onOpen: () => void }) {
  return (
    <motion.button className="sheetcard" onClick={onOpen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
      <FileText aria-hidden="true" size={18} />
      <span><b>{title}</b><small>Published. Open to read, edit or print.</small></span>
      <ArrowRight aria-hidden="true" size={16} />
    </motion.button>
  )
}
