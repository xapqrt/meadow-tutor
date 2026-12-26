// Every real teacher message and document, rendered through the app's own pipeline: any formula error fails.
// The corpus is your chat, so it lives in data/ (git-ignored); refresh it with tools/format-audit/export_corpus.py.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import katex from 'katex'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import rehypeKatex from 'rehype-katex'
import { visit } from 'unist-util-visit'
import { autoMath, norm } from '../src/Md'
import { bareTex } from '../src/Tex'

const file = new URL('../../data/format-corpus.json', import.meta.url)
const corpus: { id: string; text: string }[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
const md = unified().use(remarkParse).use(remarkMath).use(remarkGfm).use(remarkRehype).use(rehypeKatex, { throwOnError: false })
const TEX_KEYS = new Set(['formula', 'tex', 'reduced', 'latex'])
const SKIP_KEYS = new Set(['svg', 'code', 'kind', 'tone', 'template', 'badge', 'unit', 'symbol'])
const CODE_LANGS = new Set(['sim', 'html', 'manim', 'meta', 'diagram'])

// LaTeX that never became a formula (a "$" lost to a table cell or nested maths) shows on screen as raw text
const RAW_TEX = /\\(?:frac|textcolor|textbf|sqrt|left|right|begin|times|cdot|implies)\b/
type Node = { type: string; value?: string; tagName?: string; properties?: { className?: string[]; title?: string }; children?: Node[] }
function mdErrors(text: string): string[] {
  const errs: string[] = []
  const tree = md.runSync(md.parse(norm(text))) as unknown as Node
  visit(tree as never, 'element', (n: Node) => {
    if (n.properties?.className?.includes('katex-error')) errs.push(String(n.properties.title ?? 'katex error').slice(0, 120))
  })
  const prose = (n: Node): void => {
    if (n.type === 'text' && (RAW_TEX.test(n.value ?? '') || /\[\[\d+:\d+\]/.test(n.value ?? ''))) errs.push('raw LaTeX on screen: ' + (n.value ?? '').trim().slice(0, 100))
    if (n.tagName === 'code' || n.tagName === 'pre' || n.properties?.className?.some((c) => c.startsWith('katex'))) return
    n.children?.forEach(prose)
  }
  prose(tree)
  return errs
}
function texErrors(tex: string): string[] {
  try { katex.renderToString(bareTex(tex), { throwOnError: true }); return [] } catch (e) { return [String((e as Error).message).slice(0, 120)] }
}
function walk(v: unknown, key: string, errs: string[]) {
  if (typeof v === 'string') { if (!SKIP_KEYS.has(key)) errs.push(...(TEX_KEYS.has(key) ? texErrors(v) : mdErrors(autoMath(v)))) }
  else if (Array.isArray(v)) v.forEach((x) => walk(x, key, errs))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k, errs)
}
function check(text: string): string[] {
  const errs: string[] = []
  const prose = text.replace(/```(\w*)\s*\n?([\s\S]*?)```/g, (_, lang: string, body: string) => {
    if (!CODE_LANGS.has(lang) && lang) { try { walk(JSON.parse(body), '', errs) } catch { /* not a tool block */ } }
    return '\n'
  })
  return [...mdErrors(prose), ...errs]
}

describe.skipIf(!corpus.length)(`all ${corpus.length} real teacher messages and documents`, () => {
  it('render without a single formula error', () => {
    const failures = corpus.flatMap((c) => check(c.text).map((e) => `${c.id}: ${e}`))
    expect(failures).toEqual([])
  })
})
