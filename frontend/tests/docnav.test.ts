import { describe, expect, it } from 'vitest'
import { analyse, resolve, SOL_START, SOL_END } from '../src/docnav'

const DOC = [
  '## Concept 1: Symmetry of nCr',
  'Some teaching.',
  '',
  '### 1.2 Key Formulas',
  '${}^nC_r = {}^nC_{n-r}$',
  '',
  '### 1.5 Worked Problems',
  '#### Type 1: Symmetry',
  '',
  '**Problem 1A:** If $C_r = C_{r+2}$, find $r$.',
  '',
  '*Solution:*',
  '1. $2r+2 = 18$.',
  '',
  '**Answer:** $8$.',
  '',
  '---',
  '',
  '**Problem 1B:** Simplify this.',
  '[[learn:1.2 Key Formulas]]',
  '',
  '*Solution:* easy.',
  '',
  '## 5. Step-by-Step Solutions to CTS Problems',
  '### CTS Problem 1: Index trap',
  '#### Problem Statement',
  'Find $T_3$.',
  '[[learn:Key formulas|Concept 1]]',
  '#### Step-by-Step Solution',
  '```python',
  '# not a heading',
  '```',
  '#### Final Answer',
  '$5$',
  '### CTS Problem 2: No link here',
  'Statement only.',
].join('\n')

describe('docnav', () => {
  const nav = analyse(DOC)
  const head = (start: string) => nav.heads.find((h) => h.text.startsWith(start))!
  it('finds headings (not inside code) and problems', () => {
    expect(nav.heads.map((h) => h.text)).not.toContain('not a heading')
    expect(nav.probs.map((p) => p.label)).toEqual(['Problem 1A', 'Problem 1B', 'CTS Problem 1: Index trap', 'CTS Problem 2: No link here'])
  })
  it('links an untagged problem to the concept it sits in', () => {
    expect(nav.probs[0].learn).toEqual([head('Concept 1').id])
  })
  it('honours [[learn:...]] tags, including several', () => {
    expect(nav.probs[1].learn).toEqual([head('1.2').id])
    expect(nav.probs[2].learn).toEqual([head('1.2').id, head('Concept 1').id])
    expect(nav.text).not.toContain('[[learn:')
  })
  it('gives no chip target when nothing teaches it, rather than a wrong one', () => {
    expect(nav.probs[3].learn).toEqual([])
  })
  it('fences each solution, answer included, and keeps everything else', () => {
    const a = nav.text.split('\n')
    const s = a.indexOf(SOL_START), e = a.indexOf(SOL_END)
    expect(s).toBeGreaterThan(-1)
    expect(a.slice(s, e).join('\n')).toContain('**Answer:** $8$.')
    expect(nav.text.split(SOL_START).length).toBe(nav.text.split(SOL_END).length)
    expect(nav.text.split(SOL_START).length - 1).toBe(3)
    expect(nav.text).toContain('# not a heading')
  })
  it('resolves loosely written targets', () => {
    expect(resolve('key formulas', nav.heads)?.text).toBe('1.2 Key Formulas')
    expect(resolve('nonsense words entirely', nav.heads)).toBeUndefined()
  })
})
