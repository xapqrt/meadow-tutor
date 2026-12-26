import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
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

const files = readdirSync('src').filter((f) => /^Sarvam.*\.tsx$/.test(f))

describe('accessible names on Sarvam form controls', () => {
  it('every input/textarea/select has aria-label, aria-labelledby, or a wrapping label', () => {
    const missing: string[] = []
    for (const f of files) {
      const src = readFileSync(join('src', f), 'utf8')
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
