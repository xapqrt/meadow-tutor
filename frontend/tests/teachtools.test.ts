import { describe, expect, it } from 'vitest'
import { parse } from '../src/Turn'

describe('Turn.tsx expressive teacher tool parser (all 11 primitives)', () => {
  it('parses all 11 teacher explanation block kinds cleanly', () => {
    const md = [
      'Intro prose.',
      '```anatomy\n{"title":"Trajectory","parts":[{"tex":"x\\\\tan\\\\theta","label":"No gravity","meaning":"Straight line"}]}\n```',
      '```morph\n{"title":"Eliminate t","steps":[{"tex":"x=u\\\\cos\\\\theta t","note":"Solve for t"}]}\n```',
      '```scrubber\n{"title":"Components","kind":"vector","param":{"name":"Angle","symbol":"θ","min":15,"max":75,"value":35}}\n```',
      '```stage\n{"title":"Energy","kind":"projectile","u":28,"angle":45}\n```',
      '```compare\n{"title":"Frames","left":{"title":"Ground","points":["a"]},"right":{"title":"Wedge","points":["b"]}}\n```',
      '```tour3d\n{"title":"Newman","views":[{"label":"Front","note":"Staggered","rx":10,"ry":20}]}\n```',
      '```chalk\n{"title":"FBD","layers":[{"label":"Wedge","caption":"Start","svg":"<line x1=\\"0\\" y1=\\"0\\" x2=\\"10\\" y2=\\"10\\"/>"}]}\n```',
      '```limit\n{"title":"Atwood","formula":"a=\\\\frac{m_1-m_2}{m_1+m_2}g","cases":[{"label":"m2=0","reduced":"a=g","outcome":"Free fall"}]}\n```',
      '```tree\n{"title":"Trajectory form","root":{"question":"Is u given?","branches":[{"label":"No","next":{"answer":"Use range form","formula":"y=x\\\\tan\\\\theta(1-x/R)"}}]}}\n```',
      '```field\n{"title":"Dipole","sources":[{"x":0.3,"y":0.5,"q":1,"label":"+q"},{"x":0.7,"y":0.5,"q":-1,"label":"-q"}]}\n```',
      '```proof\n{"title":"Complementary range","intuition":"sin(2(90-θ)) = sin(2θ)","sketch":["Write R","Replace θ"],"rigorous":"Full derivation"}\n```',
    ].join('\n\n')

    const segs = parse(md)
    const kinds = segs.filter((s) => s.k !== 'md' || s.text.trim()).map((s) => s.k)
    expect(kinds).toEqual([
      'md', 'anatomy', 'morph', 'scrubber', 'stage', 'compare', 'tour3d', 'chalk', 'limit', 'tree', 'field', 'proof',
    ])
  })

  it('ignores malformed JSON blocks gracefully without crashing', () => {
    const segs = parse('Hello\n```anatomy\n{not valid json\n```\nWorld')
    expect(segs.map((s) => s.k)).toEqual(['md', 'md'])
  })

  it('emits pending segment while a tool block is still streaming', () => {
    const segs = parse('Watch this:\n```field\n{"title":"Dipole"')
    expect(segs.map((s) => s.k)).toEqual(['md', 'pending'])
  })
})
