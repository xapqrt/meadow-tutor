import { describe, expect, it } from 'vitest'
import { normalizeSim } from '../src/Sim'

describe('normalizeSim', () => {
  it('does not inject p5 into Plotly visuals that define a draw() helper', () => {
    const code = `<!-- libs: plotly -->
<div id="plot"></div>
<script>
function draw(deg) { Plotly.react('plot', [], {}); }
draw(30);
</script>`
    const res = normalizeSim(code)
    expect(res.libs).toContain('plotly')
    expect(res.libs).not.toContain('p5')
  })

  it('does not inject p5 into Three.js visuals that define draw()', () => {
    const code = `import * as THREE from 'three';
function draw() { renderer.render(scene, camera); }`
    const res = normalizeSim(code)
    expect(res.libs).toContain('three')
    expect(res.libs).not.toContain('p5')
  })

  it('auto-detects p5 for bare setup/draw sketches when no other visual lib is used', () => {
    const code = `function setup() { createCanvas(400, 300); }
function draw() { background(240); }`
    const res = normalizeSim(code)
    expect(res.libs).toContain('p5')
    expect(res.body).toContain('<script>')
  })
})
