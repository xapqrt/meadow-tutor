import { describe, expect, it } from 'vitest'
import { norm } from '../src/Md'

// Teacher text goes through norm() before markdown: highlights and tap-to-reveal become link markers,
// and must never break maths or code.
describe('norm', () => {
  it('highlights plain text', () => {
    expect(norm('pick ==any pair== now')).toBe('pick [any pair](#mark) now')
  })
  it('highlights around maths keep the maths intact', () => {
    expect(norm('which is ==$^nC_r$==.')).toBe('which is [$^nC_r$](#mark).')
    expect(norm('==ratio $a/b$ rule== ok')).toBe('[ratio $a/b$ rule](#mark) ok')
  })
  it('emphasis inside maths becomes a box, never link markup (the [120](#mark) bug)', () => {
    expect(norm('$\\frac{10 \\times 9}{2} = ==120==$')).toBe('$\\frac{10 \\times 9}{2} = \\boxed{120}$')
    expect(norm('$$a == b$$')).toBe('$$a == b$$')
    expect(norm('$x||y$')).toBe('$x||y$')
  })
  it('never touches code', () => {
    expect(norm('`a == b`')).toBe('`a == b`')
    expect(norm('```\nif (a == b || c) {}\n```')).toBe('```\nif (a == b || c) {}\n```')
  })
  it('tap to reveal', () => {
    expect(norm('answer: ||42||')).toBe('answer: [42](#reveal)')
  })
  it('citations become chips', () => {
    expect(norm('see [[3:12]]')).toBe('see [p.12](#cite-3-12)')
  })
  it('\\( \\) and \\[ \\] become dollars', () => {
    expect(norm('\\(x^2\\) and \\[y\\]')).toBe('$x^2$ and $$y$$')
  })
  it('a stray single == is left alone', () => {
    expect(norm('a == b in words')).toBe('a == b in words')
  })
})

import { splitOptions } from '../src/QuestionCard'
describe('question card options', () => {
  it('pulls (A)-(D) lines out of the text', () => {
    const r = splitOptions('Pick one:\n- (A) $^{n+1}C_r$\n- (B) $^nC_r$\n(C) x\nD. y\nWhich?')
    expect(r.options.map((o) => o.k)).toEqual(['A', 'B', 'C', 'D'])
    expect(r.options[1].text).toBe('$^nC_r$')
    expect(r.rest).toBe('Pick one:\nWhich?')
  })
  it('leaves text alone when there are no options', () => {
    expect(splitOptions('A. single line only').options).toEqual([])
  })
})

import { same, seeded } from '../src/Cards'
describe('cards', () => {
  it('numerical answers allow JEE 2-decimal rounding, nothing more', () => {
    expect(same('12.50', '12.5')).toBe(true)
    expect(same('3.14', '3.14159')).toBe(true)
    expect(same('3.1', '3.14159')).toBe(false)
    expect(same('−2', '-2')).toBe(true)
    expect(same('Ne', 'ne')).toBe(true)
  })
  it('order cards are always shuffled, and the same way each time', () => {
    const xs = [1, 2, 3, 4, 5]
    expect(seeded(xs, 'k')).not.toEqual(xs)
    expect(seeded(xs, 'k')).toEqual(seeded(xs, 'k'))
    expect([...seeded(xs, 'k')].sort()).toEqual(xs)
    expect(seeded([1, 2], 'z')).toEqual([2, 1])
  })
})

import { normalizeSim } from '../src/Sim'
describe('sim sandbox', () => {
  it('bare p5 code (the white-box bug) gets a script tag and p5', () => {
    const r = normalizeSim('let x = 150; function setup() { createCanvas(360, 160) } function draw() { background(245) }')
    expect(r.body.startsWith('<script>')).toBe(true)
    expect(r.libs).toContain('p5')
  })
  it('html with a libs line is left alone, and missing libs are added', () => {
    const code = '<!-- libs: plotly -->\n<div id="g"></div><script>Plotly.newPlot("g", []); JXG.JSXGraph</script>'
    const r = normalizeSim(code)
    expect(r.body).toBe(code)
    expect(r.libs.sort()).toEqual(['jsxgraph', 'plotly'])
  })
  it('bare three.js module code becomes a module script', () => {
    const r = normalizeSim("import * as THREE from 'three'\nconst s = new THREE.Scene()")
    expect(r.body.startsWith('<script type="module">')).toBe(true)
    expect(r.libs).toContain('three')
  })
})

import { readFileSync } from 'node:fs'
describe('sim bridge script', () => {
  it('is valid JavaScript (a broken regex once silently killed every visual status message)', () => {
    const s = readFileSync(new URL('../src/Sim.tsx', import.meta.url), 'utf8')
    const a = s.indexOf('const bridge = `') + 16, b = s.indexOf('`', a)
    const src = s.slice(a, b).replace('<script>', '').replace('</script>', '').replace('${JSON.stringify(id)}', '"x"')
    const js = new Function('return `' + src + '`')() as string  // what the template literal produces
    expect(() => new Function(js)).not.toThrow()
    expect(js).toContain('/function\\s*\\w*\\s*\\(')
  })
})

describe('boxed repair', () => {
  it('shows a box when \\boxed lost its backslash-b or sits outside maths (the "oxed{" glitch)', () => {
    expect(norm('4. Result: oxed{{}^8C_4}.')).toBe('4. Result: $\\boxed{{}^8C_4}$.')
    expect(norm('so \\boxed{12} is it')).toBe('so $\\boxed{12}$ is it')
    expect(norm('the word boxed and oxen{x}')).toBe('the word boxed and oxen{x}')
    expect(norm('$\\boxed{5}$')).toBe('$\\boxed{5}$')
  })
})

import { autoMath, spaceDisplay } from '../src/Md'
describe('display maths spacing (formulas squashed into the sentence)', () => {
  it('adds blank lines around a $$ block that hugs a sentence', () => {
    expect(spaceDisplay('You wrote:\n$$K = \\frac{p^2}{2m}$$\nSince K')).toBe('You wrote:\n\n$$K = \\frac{p^2}{2m}$$\n\nSince K')
  })
  it('works inside a blockquote callout and for multi-line blocks', () => {
    expect(spaceDisplay('> **Key idea:** linked by:\n> $$K = x$$')).toBe('> **Key idea:** linked by:\n>\n> $$K = x$$')
    expect(spaceDisplay('text\n$$\na\n$$\nmore')).toBe('text\n\n$$\na\n$$\n\nmore')
  })
  it('leaves good input and code alone', () => {
    expect(spaceDisplay('a\n\n$$x$$\n\nb')).toBe('a\n\n$$x$$\n\nb')
    expect(spaceDisplay('```\n$$x$$\n```')).toBe('```\n$$x$$\n```')
    expect(spaceDisplay('inline $x$ and $$y$$ mid-line')).toBe('inline $x$ and $$y$$ mid-line')
  })
})
describe('bare LaTeX in tool labels', () => {
  it('wraps the maths run, keeps the prose', () => {
    expect(autoMath('Forgot that momentum is p = \\sqrt{2mK}')).toBe('Forgot that momentum is $p = \\sqrt{2mK}$')
    expect(autoMath('K is constant, so p \\propto \\sqrt{m}')).toBe('K is constant, so $p \\propto \\sqrt{m}$')
    expect(autoMath('Taking \\sqrt{4} gives 2 in denominator')).toBe('Taking $\\sqrt{4}$ gives 2 in denominator')
    expect(autoMath('already $x$ fine \\alpha')).toBe('already $x$ fine \\alpha')
    expect(autoMath('plain words only')).toBe('plain words only')
  })
})
