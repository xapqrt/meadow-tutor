/**
 * Neuro-Symbolic Workbench Modal (lazy-loaded via StageMode ⌘J Instrument Switcher):
 * Hosts Step Microscope (SymPy/Z3 counterexamples), Calibration & Hypercorrection Quarantine,
 * Frame & Phase Synchronizer, 2x2 Variation Matrix, Mechanism Bench, Dual Invariant Canvas, and Sketch POE.
 */
import { useEffect, useState } from 'react'
import { api } from './api'
import {
  DualInvariantCanvas,
  FramePhaseSync,
  MolMechanismBench,
  SketchPredictGate,
  VariantMatrix,
} from './StagePrimitivesNext'

export type NeuroTab = 'microscope' | 'calibration' | 'frame' | 'matrix' | 'mol' | 'dual' | 'poe'

export function NeuroLabsModal({
  initialTab = 'microscope',
  onClose,
}: {
  initialTab?: NeuroTab
  onClose: () => void
}) {
  const [tab, setTab] = useState<NeuroTab>(initialTab)
  const [poeIdx, setPoeIdx] = useState(0)

  const POE_PRESETS = [
    { id: 'sin', label: 'E(x) = sin(x)', domain: [0, 6.28] as [number, number], range: [-1.4, 1.4] as [number, number], xLabel: 'x', yLabel: 'E(x)', expr: 'sin(x)', landmarks: [{ x: 3.14, label: 'π' }] },
    { id: 'cubic', label: 'U(x) = x³ − 3x', domain: [-2.4, 2.4] as [number, number], range: [-4, 4] as [number, number], xLabel: 'x', yLabel: 'U(x)', expr: 'x^3 - 3*x', landmarks: [{ x: -1, label: 'max' }, { x: 1, label: 'min' }] },
    { id: 'damped', label: 'Damped e⁻⁰·³ᵗcos(2t)', domain: [0, 8] as [number, number], range: [-1.2, 1.2] as [number, number], xLabel: 't', yLabel: 'x(t)', expr: 'exp(-0.3*x)*cos(2*x)', landmarks: [{ x: 3.14, label: 'T' }] },
    { id: 'parab', label: 'y = x² − 2x', domain: [-1.5, 3.5] as [number, number], range: [-1.5, 4] as [number, number], xLabel: 'x', yLabel: 'y', expr: 'x^2 - 2*x', landmarks: [{ x: 1, label: 'vtx' }] },
  ]
  const poe = POE_PRESETS[poeIdx]

  // Step Microscope state
  const [stepFrom, setStepFrom] = useState('sqrt(x + 2) = x')
  const [stepTo, setStepTo] = useState('x + 2 = x^2')
  const [stepVar, setStepVar] = useState('x')
  const [stepRes, setStepRes] = useState<{ status: string; glyph: string; engine: string; message: string; witness: Record<string, unknown> | null } | null>(null)
  const [diagPicked, setDiagPicked] = useState<string | null>(null)

  // Calibration & Quarantine state
  const [cbm, setCbm] = useState<{
    total: number
    brier: number | null
    curve: Array<{ tier: number; stated: number; actual: number | null; n: number }>
    overconfident_chapters: Array<{ chapter: string; bias: number; n: number }>
    quarantine_active: number
    quarantine: Array<{ id: number; chapter: string; concept: string; causal_note: string; cleared_count: number }>
  } | null>(null)

  useEffect(() => {
    if (tab !== 'calibration') return
    let dead = false
    api.neuroCbmStats().then((d) => { if (!dead) setCbm(d) }).catch(() => {})
    return () => { dead = true }
  }, [tab])

  const runMicroscope = async () => {
    setDiagPicked(null)
    try {
      const res = await api.neuroStepVerify({ step_from: stepFrom, step_to: stepTo, variable: stepVar })
      setStepRes(res)
    } catch (e) {
      setStepRes({ status: 'error', glyph: '!', engine: 'sympy', message: String(e), witness: null })
    }
  }

  return (
    <div className="ed-sheet" data-testid="neuro-workbench" data-active-tab={tab}>
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Neuro-symbolic instruments</span>
          <h2>Deterministic STEM Workbench</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

        <div className="ns-tabs">
          {([
            ['microscope', 'Step Microscope'],
            ['calibration', 'Calibration & Quarantine'],
            ['poe', 'Sketch POE'],
            ['frame', 'Frame & Phase'],
            ['matrix', '2×2 Matrix'],
            ['mol', 'Mechanism Bench'],
            ['dual', 'Dual & Wave Tank'],
          ] as [NeuroTab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`neuro-tab-${id}`} className={`ns-btn ${tab === id ? 'ns-btn-primary' : ''}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="ns-body">
          {tab === 'microscope' && (
            <div className="ns-card">
              <div className="ns-head">
                <span className="ns-kicker">SYMPY + Z3 STEP-LEVEL EQUIVALENCE & COUNTEREXAMPLE WITNESS</span>
                <div className="ns-actions">
                  <button type="button" className="ns-btn" onClick={() => { setStepFrom('sqrt(x + 2) = x'); setStepTo('x + 2 = x^2') }}>Squaring</button>
                  <button type="button" className="ns-btn" onClick={() => { setStepFrom('x^2 = 3*x'); setStepTo('x = 3') }}>÷ by x</button>
                  <button type="button" className="ns-btn" onClick={() => { setStepFrom('1/x < 1'); setStepTo('1 < x') }}>1/x &lt; 1 Flip</button>
                  <button type="button" className="ns-btn" onClick={() => { setStepFrom('(x^2 - 1)/(x - 1) = 2'); setStepTo('x + 1 = 2') }}>Hole x=1</button>
                  <button type="button" className="ns-btn" onClick={() => { setStepFrom('log(x^2) = 0'); setStepTo('2*log(x) = 0') }}>Log Domain</button>
                  <button type="button" className="ns-btn" onClick={() => { setStepFrom('2*x + 4 = 10'); setStepTo('x = 3') }}>Valid ⇔</button>
                </div>
              </div>
              <div className="ns-step-inputs">
                <label>Line 1<input data-testid="step-from-input" value={stepFrom} onChange={(e) => setStepFrom(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void runMicroscope()} /></label>
                <label>Line 2<input data-testid="step-to-input" value={stepTo} onChange={(e) => setStepTo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void runMicroscope()} /></label>
                <label className="ns-var">Var<input data-testid="step-var-input" value={stepVar} onChange={(e) => setStepVar(e.target.value)} /></label>
                <button type="button" className="ns-btn ns-btn-primary" data-testid="step-verify-btn" onClick={() => void runMicroscope()}>Verify Step</button>
              </div>
              {stepRes && (
                <div data-testid="step-result" className={`ns-diff-bar ${stepRes.glyph === '≡' ? 'is-ok' : 'is-bad'}`}>
                  <span className="ns-glyph">{stepRes.glyph}</span>
                  <span><strong>[{stepRes.engine.toUpperCase()}]</strong> {stepRes.message}</span>
                </div>
              )}
              {stepRes && stepRes.glyph !== '≡' && (
                <div className="ns-cbm-row">
                  <span>Why did the witness break ⇔?</span>
                  {['1 · Squaring lost sign', '2 · Divided by 0', '3 · Domain narrowed', '4 · Trig branch'].map((d) => (
                    <button key={d} type="button" className={`ns-btn ${diagPicked === d ? 'ns-btn-primary' : ''}`} onClick={() => setDiagPicked(d)}>{d}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'calibration' && (
            <div className="ns-card">
              <div className="ns-head">
                <span className="ns-kicker">3-KEY CERTAINTY CALIBRATION & DAY +2 / +7 HYPERCORRECTION QUARANTINE</span>
                <span className="ns-kicker">Brier: <b>{cbm?.brier != null ? cbm.brier.toFixed(3) : '—'}</b> · Active Quarantine: <b>{cbm?.quarantine_active ?? 0}</b></span>
              </div>
              {cbm && cbm.total > 0 ? (
                <>
                  <div className="ns-cal-grid" data-testid="cbm-stats">
                    {cbm.curve.map((c) => (
                      <div key={c.tier} className="ns-cal-box">
                        <span>Tier {c.tier} (Stated {Math.round(c.stated * 100)}%)</span>
                        <strong>{c.actual != null ? `${Math.round(c.actual * 100)}% actual` : '—'}</strong>
                        <small>n = {c.n}</small>
                      </div>
                    ))}
                  </div>
                  {cbm.quarantine.length > 0 && (
                    <div className="ns-quar-list">
                      <div className="ns-sublabel">ACTIVE HYPERCORRECTION QUARANTINE (CLEARS AFTER 2 SEPARATE-DAY PASSES)</div>
                      {cbm.quarantine.map((q) => (
                        <div key={q.id} className="ns-quar-row" data-testid={`quarantine-row-${q.id}`}>
                          <div>
                            <strong>{q.chapter || 'General'} · {q.concept || 'Blunder'}</strong>
                            <div className="muted">{q.causal_note || 'High-confidence miss'} · Clears: {q.cleared_count}/2</div>
                          </div>
                          <button
                            type="button"
                            className="ns-btn ns-btn-primary"
                            onClick={async () => {
                              await api.neuroQuarantineResolve(q.id, true)
                              setCbm(await api.neuroCbmStats())
                            }}
                          >
                            Mark Retest Passed
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="muted">Log 1–3 Certainty tiers during Review to build your personal Brier calibration curve and Day +2 / +7 Quarantine queue.</p>
              )}
            </div>
          )}

          {tab === 'poe' && (
            <div>
              <div className="ns-actions" style={{ marginBottom: 10 }}>
                {POE_PRESETS.map((p, i) => (
                  <button key={p.id} type="button" className={`ns-btn ${poeIdx === i ? 'ns-btn-primary' : ''}`} onClick={() => setPoeIdx(i)}>
                    {p.label}
                  </button>
                ))}
              </div>
              <SketchPredictGate
                key={poe.id}
                domain={poe.domain}
                range={poe.range}
                xLabel={poe.xLabel}
                yLabel={poe.yLabel}
                landmarks={poe.landmarks}
                truthExpr={poe.expr}
                requireCertainty
              />
            </div>
          )}

          {tab === 'frame' && <FramePhaseSync systemId="bead_hoop" />}
          {tab === 'matrix' && <VariantMatrix />}
          {tab === 'mol' && <MolMechanismBench initialMode="curved_arrow" />}
          {tab === 'dual' && <DualInvariantCanvas initialMode="algebraic_geometric" />}
        </div>
    </div>
  )
}
