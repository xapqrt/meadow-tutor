import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  DualInvariantCanvas,
  FramePhaseSync,
  MolMechanismBench,
  SketchPredictGate,
  VariantMatrix,
  type VariantMatrixSpec,
} from '../src/StagePrimitivesNext'
import { NeuroLabsModal, type NeuroTab } from '../src/NeuroLabs'

const SAMPLE_MATRIX: VariantMatrixSpec = {
  id: 'cft_spin',
  title: 'Crystal Field Splitting (Δ₀ vs P)',
  subject: 'Inorganic Chemistry',
  rowAxisLabel: 'Ligand',
  rowHeaders: ['Weak (H₂O)', 'Strong (CN⁻)'],
  colAxisLabel: 'd-Count',
  colHeaders: ['d⁵ (Fe³⁺/Mn²⁺)', 'd⁶ (Fe²⁺/Co³⁺)'],
  cells: [
    { rowIdx: 0, colIdx: 0, title: '[Fe(H₂O)₆]³⁺', visualSpec: { type: 'cft', value: 't2g3 eg2' }, observableMetrics: [{ label: 'n', value: '5' }], outcomeLabel: 'High-Spin' },
    { rowIdx: 0, colIdx: 1, title: '[Fe(H₂O)₆]²⁺', visualSpec: { type: 'cft', value: 't2g4 eg2' }, observableMetrics: [{ label: 'n', value: '4' }], outcomeLabel: 'High-Spin' },
    { rowIdx: 1, colIdx: 0, title: '[Fe(CN)₆]³⁻', visualSpec: { type: 'cft', value: 't2g5 eg0' }, observableMetrics: [{ label: 'n', value: '1' }], outcomeLabel: 'Low-Spin' },
    { rowIdx: 1, colIdx: 1, title: '[Fe(CN)₆]⁴⁻', visualSpec: { type: 'cft', value: 't2g6 eg0' }, observableMetrics: [{ label: 'n', value: '0' }], outcomeLabel: 'Diamagnetic', isMaskedTarget: true },
  ],
  justificationMenu: [
    { id: 'j1', label: 'Δ₀ > P forces pairing into t₂g⁶', isCorrect: true, explanation: 'CN⁻ is a strong-field ligand.' },
    { id: 'j2', label: 'Hund rule always prevents pairing', isCorrect: false, explanation: 'Broken when Δ₀ > P.' },
  ],
  perturbation: { id: 'ratio', label: 'Δ₀ / P ratio', range: [0.4, 2.0, 0.1], value: 1.4 },
}

describe('Live React render & zero-NaN SVG audit', () => {
  it('renders SketchPredictGate cleanly with axes, landmarks, and certainty gate', () => {
    const html = renderToStaticMarkup(
      <SketchPredictGate
        domain={[-2, 2]}
        range={[-3, 3]}
        xLabel="x"
        yLabel="U(x)"
        landmarks={[{ x: -1, label: 'max' }, { x: 1, label: 'min' }]}
        truthExpr="x^3 - 3*x"
        requireCertainty
      />,
    )
    expect(html).toContain('<svg')
    expect(html).toContain('Certainty:')
    expect(html).toContain('data-testid="sketch-predict-gate"')
    expect(html).not.toContain('NaN')
    expect(html).not.toContain('undefined')
  })

  it('renders VariantMatrix with 2x2 grid, masked target, and justification menu', () => {
    const html = renderToStaticMarkup(<VariantMatrix matrix={SAMPLE_MATRIX} />)
    expect(html).toContain('ns-matrix-wrap')
    expect(html).toContain('data-testid="variant-matrix"')
    expect(html).toContain('PREDICT BELOW (KEYS 1–4)')
    expect(html).not.toContain('Diamagnetic')
    expect(html).not.toContain('NaN')
  })

  it('renders MolMechanismBench in both curved_arrow and conformer_scan modes', () => {
    const h1 = renderToStaticMarkup(<MolMechanismBench initialMode="curved_arrow" />)
    expect(h1).toContain('<svg')
    expect(h1).toContain('HO⁻')
    expect(h1).toContain('data-testid="mol-bench"')
    expect(h1).not.toContain('NaN')

    const h2 = renderToStaticMarkup(<MolMechanismBench initialMode="conformer_scan" />)
    expect(h2).toContain('<svg')
    expect(h2).toContain('180° (anti)')
    expect(h2).not.toContain('NaN')
  })

  it('renders DualInvariantCanvas in both algebraic_geometric and webgpu_field modes', () => {
    const h1 = renderToStaticMarkup(<DualInvariantCanvas initialMode="algebraic_geometric" />)
    expect(h1).toContain('<polygon')
    expect(h1).toContain('det(A) =')
    expect(h1).toContain('e₁′')
    expect(h1).toContain('data-testid="dual-canvas"')
    expect(h1).not.toContain('NaN')

    const h2 = renderToStaticMarkup(<DualInvariantCanvas initialMode="webgpu_field" />)
    expect(h2).toContain('<canvas')
    expect(h2).toContain('Screen Probe:')
    expect(h2).not.toContain('NaN')
  })

  it('renders FramePhaseSync loading shell cleanly', () => {
    const html = renderToStaticMarkup(<FramePhaseSync systemId="bead_hoop" />)
    expect(html).toContain('ns-card')
    expect(html).not.toContain('NaN')
  })

  it('renders NeuroLabsModal cleanly across all 7 workbench tabs using .ed-sheet', () => {
    const tabs: NeuroTab[] = ['microscope', 'calibration', 'poe', 'frame', 'matrix', 'mol', 'dual']
    for (const t of tabs) {
      const html = renderToStaticMarkup(<NeuroLabsModal initialTab={t} onClose={() => {}} />)
      expect(html).toContain('ed-sheet')
      expect(html).toContain('data-testid="neuro-workbench"')
      expect(html).not.toContain('v2-modal-backdrop')
      expect(html).not.toContain('NaN')
    }
  })
})
