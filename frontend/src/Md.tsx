import { createContext, lazy, Suspense, useContext, useState, useSyncExternalStore, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import { Check, CornerDownRight, X } from 'lucide-react'
import remarkGfm from 'remark-gfm'

/** Clicking a [[doc:page]] citation opens that page of the source. */
export const CiteContext = createContext<((doc: number, page: number) => void) | null>(null)

/** The document reader's hooks for the markers docnav.ts writes: anchors, "Stuck? Learn" chips, "Got it" marks. */
export type NavApi = {
  learn: (head: string, from: HTMLElement) => void
  isDone: (prob: string) => boolean
  toggle: (prob: string) => void
  subscribe: (f: () => void) => () => void
}
export const NavContext = createContext<NavApi | null>(null)

function DoneChip({ nav, id }: { nav: NavApi; id: string }) {
  const done = useSyncExternalStore(nav.subscribe, () => nav.isDone(id))
  return (
    <button className={'donechip' + (done ? ' on' : '')} aria-pressed={done} data-prob={id} onClick={() => nav.toggle(id)}
      title={done ? 'Marked as solved. Click to undo' : 'Mark as solved'}>
      <Check aria-hidden="true" size={13} /> {done ? 'Solved' : 'Got it'}
    </button>
  )
}

/** Display maths, made parseable:
 *  1. "$$...$$" on its own line right after a sentence is read as INLINE maths unless a blank line separates it (the
 *     formula then gets squashed into the sentence): give every display block blank lines around it.
 *  2. A multi-line block written "$$\begin{aligned}" ... "\end{aligned}$$": remark-math treats text after an
 *     opening "$$" like a code fence's info string and DROPS it (so \begin{aligned} vanished and KaTeX showed red
 *     "&" errors), and "...$$" is not a closing fence (the block ran on): put both fences on lines of their own.
 *  Works inside blockquotes ("> $$...") and list items; never touches code fences. */
export const spaceDisplay = (s: string): string => {
  const out: string[] = []
  let fence = false, open = false, q = '', after = false
  for (const line of s.split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence
    const m = !fence ? line.match(/^((?:\s*>)*\s*)\$\$/) : null
    const pre = line.match(/^((?:\s*>)*\s*)/)?.[1] ?? ''
    if (after && line.trim() !== '' && line.trim() !== pre.trim()) out.push(q.trimEnd())
    after = false
    if (!open && m) {
      q = m[1]
      if (out.length && out[out.length - 1].trim() !== q.trim()) out.push(q.trimEnd())
      const rest = line.slice(m[0].length)
      const one = rest.match(/^([\s\S]*?)\$\$\s*$/)
      if (one) {  // "$$x$$" alone on a line is INLINE maths to remark-math (small, no box): make it a real display block
        after = true
        if (one[1].trim()) out.push(q + '$$', q + one[1].trim(), q + '$$'); else out.push(line)
        continue
      }
      if (rest.includes('$$')) { after = true; out.push(line); continue }
      open = true
      out.push(q + '$$')
      if (rest.trim()) out.push(q + rest.trim())  // "$$\begin{aligned}" -> "$$" + "\begin{aligned}"
      continue
    }
    if (open && line.includes('$$')) {
      open = false; after = true
      const body = line.slice(0, line.lastIndexOf('$$'))
      if (body.trim() && body.trim() !== q.trim()) out.push(body.trimEnd())  // "\end{aligned}$$" -> "\end{aligned}" + "$$"
      out.push(q + '$$')
      continue
    }
    out.push(line)
  }
  return out.join('\n')
}

/** Short labels in teaching tools sometimes carry bare LaTeX ("p = \sqrt{2mK}" without $): wrap the maths runs. */
export const autoMath = (s: string): string => {
  if (s.includes('$') || !/\\[a-zA-Z]{2,}/.test(s)) return s
  // split on spaces only outside braces, so "\text{ terms}" stays one token (it was cut in half: KaTeX errors)
  const toks: string[] = []
  let cur = '', depth = 0
  for (const ch of s) {
    const sp = /\s/.test(ch)
    if (depth === 0 && sp !== /\s/.test(cur.slice(-1) || (sp ? ' ' : 'x'))) { if (cur) toks.push(cur); cur = '' }
    if (ch === '{') depth++
    else if (ch === '}') depth = Math.max(0, depth - 1)
    cur += ch
  }
  if (cur) toks.push(cur)
  const space = (t: string) => !/\S/.test(t)
  const mathy = (t: string) => /\\[a-zA-Z]|[\^_=<>]|^[\d.+\-*/()]+$/.test(t) || /^[A-Za-z](_\w+)?$/.test(t)
  const strong = (t: string) => /\\[a-zA-Z]|[\^_=]/.test(t)
  const out: string[] = []
  for (let i = 0; i < toks.length; i++) {
    if (space(toks[i]) || !mathy(toks[i])) { out.push(toks[i]); continue }
    let j = i, hasStrong = false
    while (j < toks.length && (space(toks[j]) || mathy(toks[j]))) { if (strong(toks[j])) hasStrong = true; j++ }
    while (j > i && space(toks[j - 1])) j--
    const run = toks.slice(i, j).join('')
    out.push(hasStrong ? `$${run}$` : run)
    i = j - 1
  }
  return out.join('')
}

// OCR/LLM text sometimes uses \( \) and \[ \]; normalise to $ / $$ so remark-math sees it.
export const norm = (s: string) =>
  (inFence = false, spaceDisplay(s)).replace(/(?<!\\)\\\(([\s\S]+?)(?<!\\)\\\)/g, '$$$1$$').replace(/(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]/g, '$$$$$1$$$$')  // never "\\(" or "\\[4pt]" (row breaks)
    .split('\n').map((l) => tableMath(nestedMath(l))).join('\n')
    .replace(/^(\s*>\s*)\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gim, (_, q: string, k: string) =>  // GitHub alerts
      `${q}**${({ NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Remember', WARNING: 'Careful', CAUTION: 'Careful' } as Record<string, string>)[k.toUpperCase()]}:**`)
    .replace(/`(\[\[(?:doc_id:)?\d+:\d+\]\](?:\s*[–-]\s*\[\[(?:doc_id:)?\d+:\d+\]\])?)`/g, '$1')  // agents wrap citations in `code`: still a link
    .replace(/\[\[(\d+:\d+)\]((?:\s*,\s*\[\d+:\d+\])+)\]/g, (_, a: string, rest: string) =>  // a group: [[24:2], [24:3]]
      [a, ...rest.match(/\d+:\d+/g)!].map((c) => `[[${c}]]`).join(' '))
    .replace(/\[\[(?:doc_id:)?(\d+):(\d+)\]\]/g, '[p.$2](#cite-$1-$2)')
    // ==highlight== and ||tap to reveal|| become link markers (rendered below). Never inside $maths$ or `code`:
    // there `=` and `||` mean something, and the student would see raw markup.
    .split('\n').map(marks).join('\n')  // ==highlight==, paired left to right (also around maths)
    .split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|```[\s\S]*?```|`[^`\n]+`)/)
    .map((part, i) => i % 2
      ? part.startsWith('`') ? part : citesOut(roomyRows(part.replace(/==(\S[^=]*?\S|\S)==/g, '\\boxed{$1}')))  // emphasis inside maths
      : part
      .replace(/\\?\x08?(?<![A-Za-z])b?oxed\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, t) => `$\\boxed{${t}}$`)  // \boxed outside maths, or with its "\b" lost
      .replace(/\|\|([^|\n]+?)\|\|/g, (_, t) => `[${t}](#reveal)`))
    .join('')

/** Maths written inside maths: `$\textcolor{red}{\textbf{Trap ($m$ vs $n$)}}$`. The inner `$` would end the formula
 *  early and leave raw LaTeX on screen; inside the braces of a text command KaTeX takes `\(m\)` instead. */
export function nestedMath(line: string): string {
  if (/^\s*```/.test(line) || !/\$\\/.test(line)) return line
  let out = '', i = 0
  while (i < line.length) {
    const c = line[i]
    if (c === '`') { const j = line.indexOf('`', i + 1); if (j < 0) break; out += line.slice(i, j + 1); i = j + 1; continue }
    if (c === '\\') { out += line.slice(i, i + 2); i += 2; continue }
    if (c !== '$') { out += c; i++; continue }
    if (line[i + 1] === '$') { const j = line.indexOf('$$', i + 2); if (j < 0) break; out += line.slice(i, j + 2); i = j + 2; continue }
    // inline formula: braces decide whether a "$" closes it or opens maths inside a text command
    let depth = 0, inner = false, j = i + 1, body = ''
    for (; j < line.length; j++) {
      const d = line[j]
      if (d === '\\') { body += line.slice(j, j + 2); j++; continue }
      if (d === '{') depth++
      else if (d === '}') depth--
      else if (d === '$') {
        if (depth <= 0) break
        body += inner ? '\\)' : '\\('; inner = !inner; continue
      }
      body += d
    }
    if (j >= line.length || inner) { out += line.slice(i); return out }  // unclosed: leave as written
    out += '$' + body + '$'; i = j + 1
  }
  return out + line.slice(i)
}

/** In a table row every "|" ends a cell, even inside $maths$, so $\left|x\right|$ tore the row apart and left raw
 *  LaTeX on screen. Inside the formula they become \vert (and a norm's \| becomes \Vert). */
const tableMath = (line: string) => !/^\s*\|/.test(line) || !line.includes('$') ? line
  : line.replace(/(?<![\\$])\$(?!\$)((?:\\.|[^$\\])+?)\$/g, (_, m: string) => '$' + m.replace(/\\\|/g, '\\Vert ').replace(/(?<!\\)\|/g, '\\vert ') + '$')

/** A page citation written inside a formula can't be a link there: it goes just after the formula. */
const citesOut = (m: string) => {
  const cites: string[] = []
  const body = m.replace(/\s*(?:\\quad|\\qquad|~)?\s*\[p\.\d+\]\(#cite-\d+-\d+\)/g, (c) => { cites.push(c.match(/\[p\.\d+\]\(#cite-\d+-\d+\)/)![0]); return '' })
  return cites.length ? body + (m.startsWith('$$') ? '\n\n' : ' ') + cites.join(' ') : m
}

/** Multi-line equations (aligned, cases, gathered): a little air between the rows, which KaTeX packs tightly. */
const roomyRows = (m: string) =>
  /\\begin\{(aligned|align\*?|cases|gathered|split)\}/.test(m) ? m.replace(/\\\\(?!\s*\[)/g, '\\\\[5pt]') : m

let inFence = false
/** ==highlight== markers on one line, paired left to right, ignoring any "==" inside $maths$ or `code` (where it
 *  means equality), and never inside a ``` code block. The old pattern paired the END of one highlight with the
 *  START of the next when maths sat between them, so "==a== ... $x$ ... ==b==" showed raw "==". */
export function marks(line: string): string {
  if (/^\s*```/.test(line)) { inFence = !inFence; return line }
  if (inFence || !line.includes('==')) return line
  const at: number[] = []
  let math = false, code = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '\\') { i++; continue }
    if (c === '`') code = !code
    else if (!code && c === '$') { if (line[i + 1] === '$') i++; math = !math }
    else if (!code && !math && c === '=' && line[i + 1] === '=' && line[i + 2] !== '=' && line[i - 1] !== '=') { at.push(i); i++ }
  }
  const pairs: [number, number][] = []
  for (let k = 0; k + 1 < at.length;) {
    const [a, b] = [at[k], at[k + 1]]
    if (/\S/.test(line[a + 2] ?? '') && /\S/.test(line[b - 1] ?? '')) { pairs.push([a, b]); k += 2 } else k += 1
  }
  for (const [a, b] of pairs.reverse()) line = `${line.slice(0, a)}[${line.slice(a + 2, b)}](#mark)${line.slice(b + 2)}`
  return line
}

function Reveal({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <button className={open ? 'reveal open' : 'reveal'} onClick={() => setOpen(true)} title={open ? '' : 'Tap to reveal'}>{children}</button>
}

// "> **Key idea:** ..." / "> **Trap:** ..." blockquotes become callouts.
const textOf = (n: ReactNode): string =>
  typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : n && typeof n === 'object' && 'props' in n ? textOf((n as { props: { children?: ReactNode } }).props.children) : ''

export const mdComponents = (setZoom: (src: string | null) => void): Components => ({

          a: ({ href, children: c }) => {
            const onCite = useContext(CiteContext)
            const nav = useContext(NavContext)
            const m = href?.match(/^#cite-(\d+)-(\d+)$/)
            if (m) return (
              <span className="citewrap">
                <button className="cite" onClick={() => onCite?.(+m[1], +m[2])} title="Open this page">{c}</button>
                <span className="citepop" role="tooltip">
                  <img src={`/api/doc/${m[1]}/page/${m[2]}/image`} alt={`Page ${m[2]}`} loading="lazy" />
                  <small>Page {m[2]} · Click to pin side-by-side</small>
                </span>
              </span>
            )
            if (href?.startsWith('#at-')) return <span className="anchor" data-at={href.slice(4)} />
            if (href?.startsWith('#learn-')) return nav
              ? <button className="learnchip" onClick={(e) => nav.learn(href.slice(7), e.currentTarget)} title="Jump to the part that teaches this">
                  <CornerDownRight aria-hidden="true" size={13} /><span className="lk">Stuck? Learn</span><span className="lt">{c}</span></button>
              : null
            if (href?.startsWith('#done-')) return nav ? <DoneChip nav={nav} id={href.slice(6)} /> : null
            if (href === '#mark') return <mark>{c}</mark>
            if (href === '#reveal') return <Reveal>{c}</Reveal>
            return <a href={href} target="_blank" rel="noreferrer">{c}</a>
          },
          img: ({ src, alt }) => (
            <button className="mdimg" onClick={() => setZoom(src ?? null)} title="Open full size" aria-label={alt ? `Open ${alt} full size` : 'Open image full size'}>
              <img src={src} alt={alt ?? ''} loading="lazy" />
            </button>
          ),
          blockquote: ({ children: c }) => {
            const t = textOf(c).trim().toLowerCase()
            const kind = /^(trap|careful|warning|watch out)/.test(t) ? 'trap' : /^(key idea|remember|rule|idea|note|tip)/.test(t) ? 'key' : 'plain'
            return <blockquote className={'callout ' + kind}>{c}</blockquote>
          },
})

export function MdBody({ src, setZoom }: { src: string; setZoom: (s: string | null) => void }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents(setZoom)}>{src}</ReactMarkdown>
}

/** Any maths in the text routes through the lazy MdMath path, so the katex chunk (about 231 KB gzipped) only
 *  loads when a formula actually renders. Plain text never pays for it. */
const hasMath = (s: string) => /\$\$|\$[^$\n]+?\$|\\\(|\\\[/.test(s)

export function Md({ children, inline }: { children: string; inline?: boolean }) {
  const [zoom, setZoom] = useState<string | null>(null)
  const src = norm(inline ? autoMath(children ?? '') : (children ?? ''))
  return (
    <div className={inline ? 'md inline' : 'md'}>
      {hasMath(src) ? (
        <Suspense fallback={<MdBody src={src} setZoom={setZoom} />}>
          <MdMath src={src} setZoom={setZoom} />
        </Suspense>
      ) : (
        <MdBody src={src} setZoom={setZoom} />
      )}
      {zoom && (
        <div className="lightbox" onClick={() => setZoom(null)} role="dialog" aria-modal="true">
          <img src={zoom} alt="" />
          <button className="icon" aria-label="Close" onClick={(e) => { e.stopPropagation(); setZoom(null) }}>
            <X aria-hidden="true" size={18} />
          </button>
        </div>
      )}
    </div>
  )
}

const MdMath = lazy(() => import('./MdMath').then((m) => ({ default: m.MdMath })))
