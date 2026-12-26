/** Reading aids for published documents, worked out from the Markdown alone:
 *  - every heading gets an anchor (contents, scroll-spy, resume);
 *  - every problem / worked example gets a "Stuck? Learn: <concept>" chip linking to the section that teaches it.
 *    Writers name that section with `[[learn:<heading text>]]` (several: `[[learn:A|B]]`); without one, the chip
 *    points at the nearest teaching section the problem sits inside, or is left out when there is none;
 *  - each problem's solution is fenced with SOL_START / SOL_END lines so practice mode can hide it.
 *  The rewritten Markdown uses link markers the Md renderer turns into anchors and chips. */

export type Head = { id: string; level: number; text: string; line: number; teach: boolean }
export type Prob = { id: string; key: string; label: string; line: number; level: number; learn: string[] }
export type DocNav = { heads: Head[]; probs: Prob[]; text: string }

export const SOL_START = '%%sol-start%%'
export const SOL_END = '%%sol-end%%'

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/
// One problem: "Problem 1A", "Worked Example 2", "CTS Problem 3", "Illustration 20", "Q4". Not "Worked Problems".
const PROBLEM = /\b(?:problem|example|illustration|question|exercise|q)\s*[#.]?\s*(?:\d+[a-z]?|[ivx]+)\b/i
const BOLD_PROBLEM = /^\s*\*\*\s*(?:cts\s+|worked\s+)?(?:problem|example|illustration|question|exercise|q)\s*[#.]?\s*\d+[a-z]?\b/i
// Headings that hold problems or solutions rather than teach (never a "learn" target).
const NOT_TEACH = /\b(worked|problems?|examples?|solutions?|self-?check|practice|exercises?|quiz|drills?|statement|step-by-step|final answer|answer|strategic|interactive|visual|simulation|explorer|summary|reference|cheat|contents)\b|^type\s*\d/i
const SOLUTION = /^\s*(?:#{1,6}\s+|[-*+]\s+)?(?:[*_]{1,2}\s*)?(?:detailed\s+)?(?:step-by-step\s+)?(?:solution|proof|sol\b|working)/i

/** Plain words of a heading, for matching and for the chip: no citations, code, emphasis or numbering. */
export const plain = (s: string) => s
  .replace(/\(?`?\[\[[^\]]*\]\]`?\)?/g, '').replace(/`[^`]*`/g, '').replace(/[*_]{1,2}/g, '').replace(/\s+/g, ' ').trim()
const words = (s: string) => plain(s).toLowerCase().replace(/\$[^$]*\$/g, ' ').replace(/[^a-z0-9.\s]/g, ' ').split(/\s+/).filter(Boolean)
const norm = (s: string) => words(s).join(' ')

/** The heading a `[[learn:...]]` target names: exact, then prefix, then section number, then most shared words. */
export function resolve(target: string, heads: Head[]): Head | undefined {
  const t = norm(target)
  if (!t) return undefined
  const num = t.match(/^(\d+(?:\.\d+)*)\b/)?.[1]
  return heads.find((h) => norm(h.text) === t)
    ?? heads.find((h) => norm(h.text).startsWith(t) || t.startsWith(norm(h.text)))
    ?? (num ? heads.find((h) => norm(h.text).startsWith(num + ' ')) : undefined)
    ?? best(t, heads)
}
function best(t: string, heads: Head[]): Head | undefined {
  const want = new Set(t.split(' ').filter((w) => w.length > 2))
  let top: Head | undefined, score = 0
  for (const h of heads) {
    const have = new Set(words(h.text).filter((w) => w.length > 2))
    const shared = [...want].filter((w) => have.has(w)).length
    const s = shared / Math.max(1, Math.min(want.size, have.size))
    if (shared >= 2 && s > score) { top = h; score = s }
  }
  return score >= 0.5 ? top : undefined
}

// words too common in maths titles to say what a problem is about
const STOP = new Set('find given show prove that this with from into using when what which their there these those where then than also each line lines term terms value values equation equations example problem question your future variation sir\'s sirs classic general point points'.split(' '))
const topic = (s: string) => new Set(words(s).filter((w) => w.length > 3 && !STOP.has(w) && !/^\d/.test(w)).map((w) => w.replace(/s$/, '')))
/** Teaching sections sharing at least two telling words with a problem's title: the best one, and a close second. */
function topical(title: string, heads: Head[]): string[] {
  const want = topic(title)
  const scored = heads.filter((h) => h.teach).map((h) => ({ h, n: [...topic(h.text)].filter((w) => want.has(w)).length }))
    .filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || a.h.line - b.h.line)
  return scored.slice(0, 2).filter((x, i) => i === 0 || x.n === scored[0].n).map((x) => x.h.id)
}

export function analyse(md: string): DocNav {
  const lines = md.split('\n')
  const fence: boolean[] = []
  let inF = false
  for (const l of lines) { if (/^\s*(```|~~~)/.test(l)) { fence.push(true); inF = !inF } else fence.push(inF) }

  const heads: Head[] = []
  lines.forEach((l, i) => {
    const m = !fence[i] && l.match(HEADING)
    if (m) heads.push({ id: 'h' + heads.length, level: m[1].length, text: m[2], line: i, teach: !NOT_TEACH.test(plain(m[2])) && !PROBLEM.test(m[2]) })
  })

  // problems, in order: a problem heading, or a paragraph that opens with a bold "Problem 1A".
  type Raw = { line: number; level: number; title: string }
  const raw: Raw[] = []
  lines.forEach((l, i) => {
    if (fence[i]) return
    const h = l.match(HEADING)
    const paraStart = i === 0 || lines[i - 1].trim() === '' || HEADING.test(lines[i - 1])
    if (h && PROBLEM.test(h[2])) raw.push({ line: i, level: h[1].length, title: h[2] })
    else if (!h && paraStart && BOLD_PROBLEM.test(l)) raw.push({ line: i, level: 7, title: l.match(/^\s*\*\*(.+?)\*\*/)?.[1] ?? l })
  })

  const ins = new Map<number, string[]>()   // extra lines to put before line i
  const drop = new Set<number>()
  const before = (i: number, s: string) => ins.set(i, [...(ins.get(i) ?? []), s])
  const prefix = new Map<number, string>()  // anchors written at the start of line i

  for (const h of heads) prefix.set(h.line, `[](#at-${h.id})`)

  const probs: Prob[] = raw.map((p, k) => {
    // a problem ends at the next problem, at a heading at its own level or above, or at a "---" rule
    let end = lines.length
    for (let i = p.line + 1; i < lines.length; i++) {
      if (fence[i]) continue
      const h = lines[i].match(HEADING)
      if ((raw[k + 1] && i === raw[k + 1].line) || (h && h[1].length <= p.level) || /^\s*(---|\*\*\*|___)\s*$/.test(lines[i])) { end = i; break }
    }
    const id = 'p' + k
    const learn: string[] = []
    let sol = -1
    for (let i = p.line + 1; i < end; i++) {
      if (fence[i]) continue
      const t = lines[i].match(/^\s*\[\[learn:([^\]]+)\]\]\s*$/i)
      if (t) {
        drop.add(i)
        for (const part of t[1].split('|')) { const hd = resolve(part, heads); if (hd && !learn.includes(hd.id)) learn.push(hd.id) }
      } else if (sol < 0 && SOLUTION.test(lines[i])) sol = i
    }
    if (!learn.length) {  // nearest teaching section the problem sits inside
      let lim = p.level
      for (const h of [...heads].reverse()) if (h.line < p.line && h.level < lim) {
        if (h.teach) { learn.push(h.id); break }
        lim = h.level
      }
    }
    if (!learn.length) learn.push(...topical(p.title, heads))  // in a problems-only section: the sections its title is about
    // the chip row goes before the solution, else after the statement's first paragraph
    let chipAt = sol
    if (chipAt < 0) {
      let i = p.line + 1
      if (p.level < 7) while (i < end && lines[i].trim() === '') i++
      while (i < end && lines[i].trim() !== '' && !HEADING.test(lines[i])) i++
      chipAt = Math.min(i, end)
    }
    const label = plain(p.title.replace(/\s*\(.*$/, '')).replace(/[\s:.,;—–-]+$/, '').slice(0, 60) || plain(p.title).slice(0, 60)
    const learnLinks = learn.map((hid) => `[${plain(heads.find((h) => h.id === hid)!.text).replace(/[[\]]/g, '')}](#learn-${hid})`)
    before(chipAt, '')
    before(chipAt, [...learnLinks, `[${label}](#done-${id})`].join(' '))
    before(chipAt, '')
    if (sol >= 0) { before(sol, SOL_START); before(sol, ''); before(end, ''); before(end, SOL_END); before(end, '') }
    prefix.set(p.line, (prefix.get(p.line) ?? '') + `[](#at-${id})`)
    return { id, key: norm(p.title).slice(0, 80), label, line: p.line, level: p.level, learn }
  })

  const out: string[] = []
  lines.forEach((l, i) => {
    for (const s of ins.get(i) ?? []) out.push(s)
    if (drop.has(i)) return
    const pre = prefix.get(i)
    if (!pre) { out.push(l); return }
    const h = l.match(/^(\s*#{1,6}\s+)(.*)$/)
    out.push(h ? h[1] + pre + h[2] : l.replace(/^(\s*)/, `$1${pre}`))
  })
  for (const s of ins.get(lines.length) ?? []) out.push(s)
  // a [[learn:...]] outside any problem becomes a chip where it stands (or goes, if it names no heading)
  const text = out.join('\n').replace(/\[\[learn:([^\]]+)\]\]/gi, (_, t: string) => t.split('|').map((x) => resolve(x, heads))
    .filter((h): h is Head => !!h).map((h) => `[${plain(h.text).replace(/[[\]]/g, '')}](#learn-${h.id})`).join(' '))
  return { heads, probs, text }
}

/** The contents outline: headings with problems under their sections, shared by the Reader sidebar and
 *  the app's chapters pane. Headings inside a problem are left out: the problem stands for them. */
export function outlineOf(nav: DocNav): { id: string; depth: number; text: string; prob?: string }[] {
  const top = Math.min(...nav.heads.map((h) => h.level), 6)
  const e: { id: string; depth: number; text: string; prob?: string }[] = []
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
}
