import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Source guard: every form control in the Sarvam cards carries an accessible
// name (aria-label / aria-labelledby) or is wrapped in a <label>.
const TAG = /<(input|textarea|select)(\s|\n)/g

function tagBlock(src: string, start: number): string {
  const lines = src.slice(start).split('\n')
  const block: string[] = [lines[0]]
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].trim()
    block.push(lines[i])
    if (/^\/>$|^\/.*>$/.test(t) || t === '>' || /^<\w/.test(t)) break
  }
  return block.join('\n')
}

const SRC = fileURLToPath(new URL('../src', import.meta.url))

const files = readdirSync(SRC).filter((f) => /^Sarvam.*\.tsx$/.test(f))

describe('accessible names on Sarvam form controls', () => {
  it('every input/textarea/select has aria-label, aria-labelledby, or a wrapping label', () => {
    const missing: string[] = []
    for (const f of files) {
      const src = readFileSync(join(SRC, f), 'utf8')
      const lineStarts = src.split('\n').map((l) => l.includes('<label'))
      const raw = src.split('\n')
      for (const m of src.matchAll(TAG)) {
        const upto = src.slice(0, m.index)
        const line = upto.split('\n').length
        const ctx = raw.slice(Math.max(0, line - 3), line).join('\n')
        const block = tagBlock(src, m.index)
        const hasName = /aria-label(?:ledby)?/.test(block) || /<label/.test(ctx)
        if (!hasName) missing.push(`${f}:${line} ${m[1]}`)
      }
      void lineStarts
    }
    expect(missing, `unlabeled controls: ${missing.join('; ')}`).toEqual([])
  })
})


// Source guard (1047bc6 pattern): every Sarvam card that drives an async
// busy state must carry an aria-live status line, so a late-appearing busy
// or error state is announced instead of appearing silently.
describe("aria-live status on async busy cards", () => {
  it("every Sarvam card with setBusy + an async call carries aria-live", () => {
    const missing: string[] = []
    for (const f of files) {
      const src = readFileSync(join(SRC, f), "utf8")
      if (!/setBusy\(/.test(src)) continue
      if (!/(await\s|fetch\()/.test(src)) continue
      if (!/aria-live/.test(src)) missing.push(f)
    }
    expect(missing, `no aria-live status line: ${missing.join("; ")}`).toEqual([])
  })
})


// Source guard (b7b2c93 pattern): every <button> carries an accessible name
// (aria-label / aria-labelledby / title) or renders visible text, so an
// icon-only button can never regress to nameless. String literals inside JSX
// expressions count as visible text; a truly icon-only button must carry a
// name attribute.
const BUTTON = /<button\b[\s\S]*?<\/button>|<button\b[^>]*\/>/g

function flattenBraces(s: string): string {
  let out = s
  while (/\{[^{}]*\}/.test(out)) out = out.replace(/\{[^{}]*\}/g, " ")
  return out
}

function openTagEnd(s: string, start: number): number {
  let depth = 0
  for (let i = start; i < s.length; i++) {
    const c = s[i]
    if (c === "{") depth++
    else if (c === "}") depth--
    else if (c === ">" && depth <= 0) return i + 1
  }
  return s.length
}

describe("accessible names on every button", () => {
  it("every button has aria-label/aria-labelledby/title or visible text", () => {
    const missing: string[] = []
    for (const f of files) {
      const src = readFileSync(join(SRC, f), "utf8")
      for (const m of src.matchAll(BUTTON)) {
        const line = src.slice(0, m.index).split("\n").length
        const end = openTagEnd(src, m.index)
        const open = src.slice(m.index, end)
        const body = src.slice(end, m.index + m[0].length)
        const named = /aria-(?:label|labelledby)|\btitle=/.test(open)
        const freeText = flattenBraces(body).replace(/<[^>]*>/g, " ").trim()
        const labelLits = (body.match(/"([^"\n]*)"/g) || [])
          .map((s) => s.slice(1, -1))
          .filter((s) => /\s|[^a-z]/.test(s))
        const renderExpr = (body.match(/\{([^{}]*)\}/g) || []).some(
          (b) => {
            const inner = b.slice(1, -1).trim()
            return inner !== "" && !/^\d+$/.test(inner) && !/[<=]/.test(b)
          }
        )
        if (!named && !freeText && !labelLits.length && !renderExpr) {
          missing.push(`${f}:${line} button`)
        }
      }
    }
    expect(missing, `nameless buttons: ${missing.join("; ")}`).toEqual([])
  })
})
