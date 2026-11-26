import { createContext, useContext, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import rehypeKatex from 'rehype-katex'
import katex from 'katex'

/** Clicking a [[doc:page]] citation opens that page of the source. */
export const CiteContext = createContext<((doc: number, page: number) => void) | null>(null)

/** "$$...$$" on its own line right after a sentence is read as INLINE maths unless a blank line separates it (the
 *  formula then gets squashed into the sentence). Give every display block blank lines around it, inside
 *  blockquotes too ("> $$...$$"), never inside code fences. */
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
      if (line.slice(m[0].length).includes('$$')) after = true; else open = true
    } else if (open && line.includes('$$')) { open = false; after = true }
    out.push(line)
  }
  return out.join('\n')
}

/** Short labels in teaching tools sometimes carry bare LaTeX ("p = \sqrt{2mK}" without $): wrap the maths runs. */
export const autoMath = (s: string): string => {
  if (s.includes('$') || !/\\[a-zA-Z]{2,}/.test(s)) return s
  const toks = s.split(/(\s+)/)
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
  spaceDisplay(s).replace(/\\\(([\s\S]+?)\\\)/g, '$$$1$$').replace(/\\\[([\s\S]+?)\\\]/g, '$$$$$1$$$$')
    .replace(/\[\[(\d+):(\d+)\]\]/g, '[p.$2](#cite-$1-$2)')
    // ==highlight== and ||tap to reveal|| become link markers (rendered below). Never inside $maths$ or `code`:
    // there `=` and `||` mean something, and the student would see raw markup.
    .replace(/==([^=\n]*?\$[^$\n]+\$[^=\n]*?)==/g, (_, t) => `[${t}](#mark)`)  // a highlight around maths
    .split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|```[\s\S]*?```|`[^`\n]+`)/)
    .map((part, i) => i % 2
      ? part.startsWith('`') ? part : part.replace(/==(\S[^=]*?\S|\S)==/g, '\\boxed{$1}')  // emphasis inside maths
      : part
      .replace(/\\?\x08?(?<![A-Za-z])b?oxed\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, t) => `$\\boxed{${t}}$`)  // \boxed outside maths, or with its "\b" lost
      .replace(/==([^=\n]+?)==/g, (_, t) => `[${t}](#mark)`)
      .replace(/\|\|([^|\n]+?)\|\|/g, (_, t) => `[${t}](#reveal)`))
    .join('')

function Reveal({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <button className={open ? 'reveal open' : 'reveal'} onClick={() => setOpen(true)} title={open ? '' : 'Tap to reveal'}>{children}</button>
}

// "> **Key idea:** ..." / "> **Trap:** ..." blockquotes become callouts.
const textOf = (n: ReactNode): string =>
  typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : n && typeof n === 'object' && 'props' in n ? textOf((n as { props: { children?: ReactNode } }).props.children) : ''

export function Md({ children, inline }: { children: string; inline?: boolean }) {
  const onCite = useContext(CiteContext)
  return (
    <div className={inline ? 'md inline' : 'md'}>
      <ReactMarkdown remarkPlugins={[remarkMath, remarkGfm]} rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ href, children: c }) => {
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
            if (href === '#mark') return <mark>{c}</mark>
            if (href === '#reveal') return <Reveal>{c}</Reveal>
            return <a href={href} target="_blank" rel="noreferrer">{c}</a>
          },
          blockquote: ({ children: c }) => {
            const t = textOf(c).trim().toLowerCase()
            const kind = /^(trap|careful|warning|watch out)/.test(t) ? 'trap' : /^(key idea|remember|rule|idea|note|tip)/.test(t) ? 'key' : 'plain'
            return <blockquote className={'callout ' + kind}>{c}</blockquote>
          },
        }}>
        {norm(inline ? autoMath(children ?? '') : (children ?? ''))}
      </ReactMarkdown>
    </div>
  )
}

export function Tex({ children, display }: { children: string; display?: boolean }) {
  let html = ''
  try {
    html = katex.renderToString(children, { displayMode: !!display, throwOnError: false })
  } catch {
    html = children
  }
  return <span className={display ? 'tex display' : 'tex'} dangerouslySetInnerHTML={{ __html: html }} />
}
