import { describe, expect, it } from 'vitest'
import { compileStageJSX, parseAnimateCue, PRIMITIVE_NAMES, sanitizeStageJSX } from '../src/StageUI'

describe('StageUI Composable JSX Runtime', () => {
  it('exposes the 18 Meadow Paper primitives', () => {
    expect(PRIMITIVE_NAMES).toContain('Stage')
    expect(PRIMITIVE_NAMES).toContain('Slider')
    expect(PRIMITIVE_NAMES).toContain('Formula')
    expect(PRIMITIVE_NAMES).toContain('Plot')
    expect(PRIMITIVE_NAMES).toContain('Vector2D')
    expect(PRIMITIVE_NAMES).toContain('SketchPredictGate')
    expect(PRIMITIVE_NAMES).toContain('FramePhaseSync')
    expect(PRIMITIVE_NAMES).toContain('VariantMatrix')
    expect(PRIMITIVE_NAMES).toContain('MolMechanismBench')
    expect(PRIMITIVE_NAMES).toContain('DualInvariantCanvas')
    expect(PRIMITIVE_NAMES.length).toBe(18)
  })

  it('compiles stateful JSX function bodies cleanly', () => {
    const code = `
      const [theta, setTheta] = useState(30);
      const val = +(Math.sin(theta * Math.PI / 180)).toFixed(2);
      return (
        <Stage title="Incline">
          <Slider label="Angle" value={theta} min={0} max={90} onChange={setTheta} />
          <Metric label="sin(θ)" value={val} />
        </Stage>
      );
    `
    const res = compileStageJSX(code)
    expect(res.error).toBeNull()
    expect(typeof res.Comp).toBe('function')
  })

  it('compiles bare JSX fragments without explicit return', () => {
    const res = compileStageJSX(`<Stage title="Quick"><Callout tone="ok">Ready</Callout></Stage>`)
    expect(res.error).toBeNull()
    expect(typeof res.Comp).toBe('function')
  })

  it('blocks unsafe browser globals inside generated UI blocks', () => {
    const res = compileStageJSX(`fetch("https://evil.test"); return <Stage title="bad" />;`)
    expect(res.Comp).toBeNull()
    expect(res.error).toMatch(/Blocked unsafe/i)
  })
  it('parses [animate:var a->b] cues and compiles useStageParam', () => {
    expect(parseAnimateCue({ kind: 'animate', arg: 'angle 20->72' })).toEqual({ name: 'angle', from: 20, to: 72 })
    expect(parseAnimateCue({ kind: 'focus', arg: 'stage' })).toBeNull()
    const { Comp, error } = compileStageJSX(`
      const [angle, setAngle] = useStageParam('angle', 35);
      return <Stage title="Tween"><Slider label="Angle" value={angle} onChange={setAngle} /></Stage>;
    `)
    expect(error).toBeNull()
    expect(Comp).toBeTypeOf('function')
  })

  it('sanitizes common LLM JSX quirks before compiling', () => {
    const messy = `
      \`\`\`jsx
      import React from 'react';
      export default function Demo() {
        const [x, setX] = useStageParam('x', 10);
        return <Stage title=“Demo”><div class="box"><Slider label="x" value={x} onChange={setX} /></div></Stage>;
      }
      \`\`\`
    `
    const cleaned = sanitizeStageJSX(messy)
    expect(cleaned).not.toContain('import React')
    expect(cleaned).not.toContain('export default')
    expect(cleaned).toContain('className="box"')
    const { Comp, error } = compileStageJSX(messy)
    expect(error).toBeNull()
    expect(Comp).toBeTypeOf('function')
  })
  it('compiles Vector2D and Plot with fn2 and definite integral shading', () => {
    const { Comp, error } = compileStageJSX(`
      return (
        <Stage title="Mechanics & Calculus">
          <Split>
            <Vector2D vectors={[{ label: 'F1', x: 3, y: 0 }, { label: 'F2', x: 0, y: 4 }]} showResultant />
            <Plot fn={(x) => x * x} fn2={(x) => 2 * x} domain={[0, 3]} shade={[0, 2]} />
          </Split>
        </Stage>
      );
    `)
    expect(error).toBeNull()
    expect(Comp).toBeTypeOf('function')
  })
  it('compiles all 5 next-gen primitives cleanly', () => {
    const code = `
      return (
        <Stage title="Neuro-Symbolic Pack">
          <SketchPredictGate domain={[0, 6.28]} range={[-1.5, 1.5]} truthExpr="sin(x)" requireCertainty />
          <FramePhaseSync systemId="bead_hoop" />
          <VariantMatrix />
          <MolMechanismBench initialMode="curved_arrow" />
          <DualInvariantCanvas initialMode="algebraic_geometric" />
        </Stage>
      );
    `
    const res = compileStageJSX(code)
    expect(res.error).toBeNull()
    expect(typeof res.Comp).toBe('function')
  })
})
