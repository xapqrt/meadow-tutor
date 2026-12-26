import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, CornerUpLeft, EyeOff, ListTree, Minus, Plus, Search, Share2, X } from 'lucide-react'
import { analyse } from './docnav'
import { Md, NavContext, type NavApi } from './Md'
import { RichDoc } from './Turn'
import { shareOrCopy } from './share'

const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) as T } catch { return d } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
const hl = () => (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights
const Highlight = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight

/** A published document, made for studying from: contents with your place in it, "Stuck? Learn" jumps from any
 *  problem to the part that teaches it (and back), practice mode, solved marks, find, text size, resume. */
export function Reader({ id, title, markdown, full }: { id: number; title: string; markdown: string; full: boolean }) {
  const nav = useMemo(() => analyse(markdown), [markdown])
  const scroller = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [toc, setToc] = useState(() => load('reader.toc', true))
  const [practice, setPractice] = useState(() => load('reader.practice', false))
  const [fs, setFs] = useState<number | null>(() => load('reader.fs', null))
  const [printing, setPrinting] = useState(false)
  const [at, setAt] = useState<string | null>(null)
  const [prog, setProg] = useState(0)
  const [back, setBack] = useState<{ top: number; label: string }[]>([])
  const [resumed, setResumed] = useState<string | null>(null)
  const [find, setFind] = useState<string | null>(null)
  const [hit, setHit] = useState({ i: 0, n: 0 })
  const hits = useRef<Range[]>([])
  const findIn = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {  // a narrow pane starts with the contents closed; full screen brings back your choice
    if (full) setToc(load('reader.toc', true)); else if ((root.current?.clientWidth ?? 999) < 640) setToc(false)
  }, [full])
  useEffect(() => { if (full || (root.current?.clientWidth ?? 0) >= 640) save('reader.toc', toc) }, [toc, full])
  useEffect(() => save('reader.practice', practice), [practice])
  useEffect(() => save('reader.fs', fs), [fs])
  useEffect(() => {  // a printout shows every solution
    const a = () => setPrinting(true), b = () => setPrinting(false)
    addEventListener('beforeprint', a); addEventListener('afterprint', b)
    return () => { removeEventListener('beforeprint', a); removeEventListener('afterprint', b) }
  }, [])

  /* ---- solved marks: kept per document, by problem wording, so edits that renumber nothing keep them ---- */
  const doneKey = `reader.done.${id}`
  const store = useRef({ done: new Set<string>(load<string[]>(doneKey, [])), subs: new Set<() => void>() })
  const keyOf = useCallback((pid: string) => nav.probs.find((p) => p.id === pid)?.key ?? pid, [nav])
  const [solved, setSolved] = useState(() => nav.probs.filter((p) => store.current.done.has(p.key)).length)
  useEffect(() => setSolved(nav.probs.filter((p) => store.current.done.has(p.key)).length), [nav])

  /* ---- moving around ---- */
  const block = (aid: string) => {
    const a = scroller.current?.querySelector<HTMLElement>(`[data-at="${aid}"]`)
    return a ? (a.closest('h1,h2,h3,h4,h5,h6,p,li') as HTMLElement | null) ?? a : null
  }
  const go = useCallback((aid: string, flash = false) => {
    const el = block(aid), sc = scroller.current
    if (!el || !sc) return
    sc.scrollTo({ top: el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 14, behavior: 'smooth' })
    if (flash) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800) }
  }, [])

  const api: NavApi = useMemo(() => ({
    learn: (head, from) => {
      const sc = scroller.current
      if (!sc) return
      const pid = from.parentElement?.querySelector<HTMLElement>('.donechip')?.dataset.prob
      const label = nav.probs.find((p) => p.id === pid)?.label ?? 'the problem'
      setBack((b) => [...b, { top: sc.scrollTop, label }])
      go(head, true)
    },
    isDone: (pid) => store.current.done.has(keyOf(pid)),
    toggle: (pid) => {
      const d = store.current.done, k = keyOf(pid)
      if (d.has(k)) d.delete(k); else d.add(k)
      save(doneKey, [...d])
      setSolved(nav.probs.filter((p) => d.has(p.key)).length)
      store.current.subs.forEach((f) => f())
    },
    subscribe: (f) => { store.current.subs.add(f); return () => { store.current.subs.delete(f) } },
  }), [nav, go, keyOf, doneKey])

  const goBack = useCallback(() => setBack((b) => {
    const last = b[b.length - 1]
    if (last) scroller.current?.scrollTo({ top: last.top, behavior: 'smooth' })
    return b.slice(0, -1)
  }), [])

  /* ---- where am I: scroll-spy, progress, and the saved place ---- */
  const anchors = useRef<HTMLElement[]>([])
  useLayoutEffect(() => { anchors.current = [...(scroller.current?.querySelectorAll<HTMLElement>('[data-at]') ?? [])] })
  const posKey = `reader.pos.${id}`
  const userScrolled = useRef(false)
  const spy = useRef(0)
  const onScroll = () => {
    userScrolled.current = true
    cancelAnimationFrame(spy.current)
    spy.current = requestAnimationFrame(() => {
      const sc = scroller.current
      if (!sc) return
      const top = sc.getBoundingClientRect().top + 90
      let cur: string | null = null
      for (const a of anchors.current) { if (a.getBoundingClientRect().top <= top) cur = a.dataset.at ?? cur; else break }
      setAt(cur)
      setProg(sc.scrollHeight > sc.clientHeight ? sc.scrollTop / (sc.scrollHeight - sc.clientHeight) : 0)
      save(posKey, cur)
    })
  }
  useEffect(() => {
    const was = load<string | null>(posKey, null)
    if (!was || was === 'h0') return
    const place = () => { if (!userScrolled.current) { const el = block(was); const sc = scroller.current
      if (el && sc) sc.scrollTop = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 14 } }
    requestAnimationFrame(() => { place(); userScrolled.current = false })
    const t = setTimeout(() => { place(); userScrolled.current = false }, 450)  // again once visuals have taken their height
    const h = nav.heads.find((x) => x.id === was), p = nav.probs.find((x) => x.id === was)
    setResumed(p?.label ?? h?.text ?? 'your place')
    const off = setTimeout(() => setResumed(null), 6000)
    return () => { clearTimeout(t); clearTimeout(off) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  /* ---- contents: the outline, problems under their sections ---- */
  const top = Math.min(...nav.heads.map((h) => h.level), 6)
  const entries = useMemo(() => {
    const e: { id: string; depth: number; text: string; prob?: string }[] = []
    // headings inside a problem ("Problem Statement", "Final Answer") are left out: the problem stands for them
    let inProb = 99
    const hs = nav.heads.filter((h) => {
      if (h.level <= inProb) inProb = nav.probs.some((p) => p.line === h.line) ? h.level : 99
      else return false
      return h.level <= top + 2
    })
    let pi = 0
    for (let k = 0; k <= hs.length; k++) {
      const line = k < hs.length ? hs[k].line : Infinity
      while (pi < nav.probs.length && nav.probs[pi].line < line) {
        const p = nav.probs[pi++]
        if (!hs.some((h) => h.line === p.line)) e.push({ id: p.id, depth: 3, text: p.label, prob: p.id })
      }
      if (k < hs.length) {
        const pr = nav.probs.find((p) => p.line === hs[k].line)
        e.push({ id: hs[k].id, depth: hs[k].level - top, text: hs[k].text, prob: pr?.id })
      }
    }
    return e
  }, [nav, top])
  // the section you're in, for the contents highlight: the last entry at or before the spy position
  const order = useMemo(() => [...nav.heads.map((h) => ({ id: h.id, line: h.line })), ...nav.probs.map((p) => ({ id: p.id, line: p.line }))]
    .sort((a, b) => a.line - b.line), [nav])
  const shown = useMemo(() => new Set(entries.map((e) => e.id)), [entries])
  const activeEntry = useMemo(() => {
    const i = order.findIndex((o) => o.id === at)
    for (let k = i; k >= 0; k--) if (shown.has(order[k].id)) return order[k].id
    return null
  }, [order, at, shown])
  const tocEl = useRef<HTMLElement>(null)
  useEffect(() => {
    const box = tocEl.current, el = activeEntry ? box?.querySelector<HTMLElement>(`[data-id="${activeEntry}"]`) : null
    if (!box || !el) return
    const y = el.offsetTop - box.offsetTop  // keep it in view without scrolling anything else
    if (y < box.scrollTop + 30 || y > box.scrollTop + box.clientHeight - 50) box.scrollTop = y - box.clientHeight / 3
  }, [activeEntry])

  /* ---- share: the device share sheet where it exists, a copied link everywhere else ---- */
  const [copied, setCopied] = useState(false)
  const shareLink = useCallback(async () => {
    const url = globalThis.location ? globalThis.location.href : ""
    if ((await shareOrCopy(title, url)) === "copied") { setCopied(true); setTimeout(() => setCopied(false), 1600) }
  }, [title])
  const step = useCallback((dir: 1 | -1) => {
    const ps = nav.probs.map((p) => p.id)
    if (!ps.length) return
    const cur = order.findIndex((o) => o.id === at)
    const lineAt = cur >= 0 ? order[cur].line : -1
    const next = dir > 0 ? nav.probs.find((p) => p.line > lineAt) : [...nav.probs].reverse().find((p) => p.line < lineAt)
    if (next) go(next.id, true)
  }, [nav, order, at, go])

  /* ---- find ---- */
  useEffect(() => {
    const reg = hl()
    const sc = scroller.current
    hits.current = []
    if (!sc || !find || find.trim().length < 2) { reg?.delete('find'); reg?.delete('find-cur'); setHit({ i: 0, n: 0 }); return }
    const q = find.trim().toLowerCase()
    const walk = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest('.katex-mathml,script,style,iframe') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    })
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = (n.textContent ?? '').toLowerCase()
      for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) {
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length); hits.current.push(r)
      }
    }
    if (reg && Highlight) reg.set('find', new Highlight(...hits.current))
    setHit({ i: 0, n: hits.current.length })
  }, [find, nav, practice])
  useEffect(() => {
    const r = hits.current[hit.i], sc = scroller.current, reg = hl()
    if (!r || !sc) { reg?.delete('find-cur'); return }
    if (reg && Highlight) reg.set('find-cur', new Highlight(r))
    const b = r.getBoundingClientRect(), s = sc.getBoundingClientRect()
    if (b.top < s.top + 40 || b.bottom > s.bottom - 40) sc.scrollTo({ top: sc.scrollTop + b.top - s.top - s.height / 3, behavior: 'smooth' })
  }, [hit])
  useEffect(() => () => { hl()?.delete('find'); hl()?.delete('find-cur') }, [])
  const nextHit = (d: 1 | -1) => setHit((h) => (h.n ? { ...h, i: (h.i + d + h.n) % h.n } : h))
  const openFind = () => { setFind((f) => f ?? ''); requestAnimationFrame(() => { findIn.current?.focus(); findIn.current?.select() }) }

  /* ---- keys: only while you're reading here (pointer or focus inside, or full screen) ---- */
  const inside = useRef(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!full && !inside.current && !root.current?.contains(document.activeElement)) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); return }
      if (typing(e.target) || e.metaKey || e.ctrlKey) return
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return }
      if (e.altKey) return
      const k = e.key
      if (k === '/') { e.preventDefault(); openFind() }
      else if (k === 'j') step(1)
      else if (k === 'k') step(-1)
      else if (k === 'b') goBack()
      else if (k === 't') setToc((v) => !v)
      else if (k === 'p') setPractice((v) => !v)
      else if (k === '+' || k === '=') setFs((v) => Math.min(24, (v ?? 17) + 1))
      else if (k === '-') setFs((v) => Math.max(14, (v ?? 17) - 1))
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [full, step, goBack])

  return (
    <div ref={root} className={'reader' + (toc ? ' withtoc' : '')} style={fs ? { '--doc-fs': `${fs}px` } as React.CSSProperties : undefined}
      onMouseEnter={() => { inside.current = true }} onMouseLeave={() => { inside.current = false }}>
      <div className="rbar">
        <button className={'rbtn' + (toc ? ' on' : '')} onClick={() => setToc((v) => !v)} aria-pressed={toc} title="Contents (T)"><ListTree size={15} /><span>Contents</span></button>
        <button className="rbtn" onClick={openFind} title="Find in document (/ or ⌘F)"><Search size={15} /><span>Find</span></button>
        <button className={'rbtn' + (practice ? ' on' : '')} onClick={() => setPractice((v) => !v)} aria-pressed={practice}
          title="Practice mode: hide solutions until you ask (P)"><EyeOff size={15} /><span>Practice</span></button>
        <button className="rbtn" onClick={shareLink} title="Share this chapter: opens your device share menu, or copies the link" aria-label="Share this chapter"><Share2 size={15} /><span>{copied ? "Copied link" : "Share"}</span></button>
        <span className="rgap" />
        {nav.probs.length > 0 && <span className="rcount" title="Problems you've marked solved · J / K moves between problems">
          <b>{solved}</b>/{nav.probs.length} solved</span>}
        <span className="rsize" role="group" aria-label="Text size">
          <button className="icon" onClick={() => setFs((v) => Math.max(14, (v ?? 17) - 1))} aria-label="Smaller text" title="Smaller text (−)"><Minus size={14} /></button>
          <button className="icon" onClick={() => setFs((v) => Math.min(24, (v ?? 17) + 1))} aria-label="Larger text" title="Larger text (+)"><Plus size={14} /></button>
        </span>
      </div>
      <i className="rprog" style={{ '--p': prog } as React.CSSProperties} aria-hidden="true" />
      <div className="rmain">
        {toc && (
          <nav className="rtoc" ref={tocEl} aria-label="Contents">
            {entries.map((e) => (
              <button key={e.id} data-id={e.id} className={`d${Math.min(e.depth, 3)}` + (e.id === activeEntry ? ' on' : '') + (e.prob ? ' prob' : '')}
                onClick={() => { go(e.id, true); if ((root.current?.clientWidth ?? 999) < 640) setToc(false) }}>
                {e.prob && <i className={'tick' + (store.current.done.has(keyOf(e.prob)) ? ' on' : '')} aria-hidden="true" />}
                <span><Md inline>{e.text.replace(/\(?`?\[\[[^\]]*\]\]`?\)?/g, '').replace(/`[^`]*`/g, '').trim()}</Md></span>
              </button>
            ))}
          </nav>
        )}
        <div className="sheetbody printable" ref={scroller} onScroll={onScroll} tabIndex={-1}>
          <h1 className="printtitle">{title}</h1>
          <NavContext.Provider value={api}>
            {nav.text.trim()
              ? <RichDoc text={nav.text} practice={practice && !printing} />
              : <p className="empty">This sheet is still empty. Ask the teacher for one in chat, or add content with the pencil button above.</p>}
          </NavContext.Provider>
        </div>
      </div>
      {back.length > 0 && (
        <button className="rback" onClick={goBack} title="Back (B)"><CornerUpLeft size={15} /> Back to <b>{back[back.length - 1].label}</b></button>
      )}
      {resumed && !back.length && (
        <div className="rresume" role="status">
          <span>Picked up at <b><Md inline>{resumed.replace(/\(?`?\[\[[^\]]*\]\]`?\)?/g, '')}</Md></b></span>
          <button onClick={() => { scroller.current?.scrollTo({ top: 0, behavior: 'smooth' }); setResumed(null) }}>Start from the top</button>
          <button className="icon" aria-label="Dismiss" onClick={() => setResumed(null)}><X size={13} /></button>
        </div>
      )}
      {find != null && (
        <div className="rfind" role="search">
          <Search size={14} />
          <input ref={findIn} value={find} placeholder="Find in this document" aria-label="Find in this document"
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); nextHit(e.shiftKey ? -1 : 1) }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setFind(null) }
            }} />
          <span className="rhits">{find.trim().length < 2 ? '' : hit.n ? `${hit.i + 1} of ${hit.n}` : 'No matches'}</span>
          <button className="icon" onClick={() => nextHit(-1)} aria-label="Previous match" disabled={!hit.n}><ArrowUp size={14} /></button>
          <button className="icon" onClick={() => nextHit(1)} aria-label="Next match" disabled={!hit.n}><ArrowDown size={14} /></button>
          <button className="icon" onClick={() => setFind(null)} aria-label="Close find"><X size={14} /></button>
        </div>
      )}
    </div>
  )
}
