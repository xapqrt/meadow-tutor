/**
 * Five Next-Generation Composable StageUI Primitives (Meadow Paper Swiss Drafting Aesthetic):
 * 1. SketchPredictGate   — Sketch-First Interpretive POE gate + topological curve diff
 * 2. FramePhaseSync      — Live Reference-Frame (F) + Phase Portrait + U_eff(q) + Constraint Gauge
 * 3. VariantMatrix       — Marton-Graulich 2x2 Contrasting-Cases matrix + live perturbation slider
 * 4. MolMechanismBench   — Deterministic Forward Curved-Arrow & 3D/Newman/MMFF94 Conformer Workbench
 * 5. DualInvariantCanvas — Direct-manipulation Shift-locked Math Duality + 2D FDTD Wave/Field Tank
 */
import React, { useEffect, useRef, useState } from 'react'
import { api } from './api'

// ---------------- 1. SketchPredictGate ----------------

export interface Landmark {
  x: number
  label: string
  style?: 'dashed' | 'dotted'
}

export interface TopologicalDiff {
  missedDiscontinuities: number[]
  signMismatchIntervals: Array<[number, number]>
  extremaCountDelta: number
  concavityMismatches: Array<[number, number]>
  interpretiveSummary: string
  truthPoints?: Array<[number, number]>
}

export function SketchPredictGate({
  domain = [0, 6.28],
  range = [-1.5, 1.5],
  xLabel = 'x',
  yLabel = 'y',
  landmarks = [],
  truthExpr = 'sin(x)',
  requireCertainty = false,
  onCommit,
  children,
}: {
  id?: string
  domain?: [number, number]
  range?: [number, number]
  xLabel?: string
  yLabel?: string
  landmarks?: Landmark[]
  truthExpr?: string
  requireCertainty?: boolean
  onCommit?: (payload: { points: Array<[number, number]>; certaintyTier?: 1 | 2 | 3; diff: TopologicalDiff }) => void
  children?: React.ReactNode
}) {
  const [pts, setPts] = useState<Array<[number, number]>>([])
  const [drawing, setDrawing] = useState(false)
  const [certainty, setCertainty] = useState<1 | 2 | 3 | undefined>(requireCertainty ? undefined : 2)
  const [committed, setCommitted] = useState<TopologicalDiff | null>(null)
  const [busy, setBusy] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)

  const w = 380
  const h = 210
  const pad = 32
  const [x0, x1] = domain
  const [y0, y1] = range
  const sx = (x: number) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - pad * 2)
  const sy = (y: number) => h - pad - ((y - y0) / (y1 - y0 || 1)) * (h - pad * 2)

  const ptFromEvent = (e: React.PointerEvent<SVGSVGElement>): [number, number] | null => {
    const r = svgRef.current?.getBoundingClientRect()
    if (!r || !r.width) return null
    const rx = ((e.clientX - r.left) / r.width) * w
    const ry = ((e.clientY - r.top) / r.height) * h
    const fx = Math.max(0, Math.min(1, (rx - pad) / (w - pad * 2)))
    const fy = Math.max(0, Math.min(1, (h - pad - ry) / (h - pad * 2)))
    return [x0 + fx * (x1 - x0), y0 + fy * (y1 - y0)]
  }

  const commit = async () => {
    if (pts.length < 3 || busy) return
    if (requireCertainty && !certainty) return
    setBusy(true)
    try {
      const diff = await api.neuroSketchDiff({
        points: pts,
        truth_expr: truthExpr,
        domain: [x0, x1],
        landmarks: landmarks.map((l) => l.x),
      })
      setCommitted(diff)
      onCommit?.({ points: pts, certaintyTier: certainty, diff })
    } catch {
      const fallback: TopologicalDiff = {
        missedDiscontinuities: [],
        signMismatchIntervals: [],
        extremaCountDelta: 0,
        concavityMismatches: [],
        interpretiveSummary: 'Prediction locked — compare your sketch against the live apparatus below.',
      }
      setCommitted(fallback)
      onCommit?.({ points: pts, certaintyTier: certainty, diff: fallback })
    } finally {
      setBusy(false)
    }
  }

  const userPath = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ')
  const truthPath = (committed?.truthPoints ?? [])
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(Math.max(y0, Math.min(y1, y))).toFixed(1)}`)
    .join(' ')

  return (
    <div className="ns-card" data-testid="sketch-predict-gate">
      <div className="ns-head">
        <span className="ns-kicker">PREDICT BEFORE OBSERVING · SKETCH {yLabel}({xLabel})</span>
        <div className="ns-actions">
          {!committed && pts.length > 0 && (
            <button type="button" className="ns-btn" onClick={() => setPts([])}>Clear</button>
          )}
          {!committed && (
            <button
              type="button"
              className="ns-btn ns-btn-primary"
              disabled={pts.length < 3 || busy || (requireCertainty && !certainty)}
              data-testid="sketch-commit-btn"
              onClick={() => void commit()}
            >
              {busy ? 'Checking…' : 'Lock & Reveal'}
            </button>
          )}
          {committed && (
            <button type="button" className="ns-btn" onClick={() => { setCommitted(null); setPts([]) }}>Redraw</button>
          )}
        </div>
      </div>

      <svg
        ref={svgRef}
        data-testid="sketch-svg"
        className="mui-plot ns-sketch-svg"
        viewBox={`0 0 ${w} ${h}`}
        style={{ touchAction: 'none', cursor: committed ? 'default' : 'crosshair' }}
        onPointerDown={(e) => {
          if (committed) return
          const p = ptFromEvent(e)
          if (!p) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setDrawing(true)
          setPts([p])
        }}
        onPointerMove={(e) => {
          if (!drawing || committed) return
          const p = ptFromEvent(e)
          if (!p) return
          setPts((prev) => {
            if (e.shiftKey && prev.length >= 1) return [prev[0], p]
            return [...prev, p]
          })
        }}
        onPointerUp={() => setDrawing(false)}
        onPointerCancel={() => setDrawing(false)}
      >
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--line-strong)" />
        <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="var(--line-strong)" />
        {y0 < 0 && y1 > 0 && <line x1={pad} y1={sy(0)} x2={w - pad} y2={sy(0)} stroke="var(--line)" strokeDasharray="3 3" />}
        {x0 < 0 && x1 > 0 && <line x1={sx(0)} y1={pad} x2={sx(0)} y2={h - pad} stroke="var(--line)" strokeDasharray="3 3" />}
        {landmarks.map((lm, i) => (
          <g key={i}>
            <line x1={sx(lm.x)} y1={pad} x2={sx(lm.x)} y2={h - pad} stroke="var(--muted)" strokeDasharray={lm.style === 'dotted' ? '2 3' : '4 3'} />
            <text x={sx(lm.x)} y={pad - 6} textAnchor="middle" fontSize="9.5" fontFamily="var(--mono)" fill="var(--muted)">{lm.label}</text>
          </g>
        ))}
        {userPath && <path d={userPath} fill="none" stroke={committed ? 'var(--muted)' : 'var(--ink)'} strokeWidth={committed ? 1.8 : 2.2} strokeDasharray={committed ? '4 3' : undefined} strokeLinejoin="round" />}
        {truthPath && <path d={truthPath} fill="none" stroke="var(--ed-accent)" strokeWidth="2.4" strokeLinejoin="round" />}
        <text x={pad} y={h - 10} fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">{x0}</text>
        <text x={w - pad} y={h - 10} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">{x1} {xLabel}</text>
        <text x={pad} y={16} fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">{yLabel} [{y0}, {y1}]</text>
      </svg>

      {requireCertainty && !committed && (
        <div className="ns-cbm-row">
          <span>Certainty:</span>
          {([1, 2, 3] as const).map((t) => (
            <button key={t} type="button" className={`ns-btn ${certainty === t ? 'ns-btn-primary' : ''}`} onClick={() => setCertainty(t)}>
              {t === 1 ? '1 · Low (<50%)' : t === 2 ? '2 · Med (50–80%)' : '3 · Certain (>80%)'}
            </button>
          ))}
        </div>
      )}

      {committed && (
        <div className="ns-diff-bar">
          <strong>Topological Diff:</strong> {committed.interpretiveSummary} <span className="ed-muted" style={{ marginLeft: 'auto', fontSize: 11 }}>Dashed: your sketch · Solid: reality</span>
        </div>
      )}

      {children && (
        <div className={committed ? 'ns-unlocked' : 'ns-frosted'}>
          {!committed && <div className="ns-frost-note">Sketch your prediction above to unlock the live apparatus</div>}
          {children}
        </div>
      )}
    </div>
  )
}

// ---------------- 2. FramePhaseSync ----------------

type FrameMode = 'lab' | 'com' | 'rotating' | 'body'

interface MechanicsData {
  systemId: string
  title: string
  availableFrames: FrameMode[]
  trajectory: {
    t: number[]
    q: number[]
    qDot: number[]
    realSpaceByFrame: Record<string, Array<[number, number]>>
    vectorsByFrame: Record<string, { real: Array<[number, number]>; pseudo: Array<[number, number]> }>
  }
  potentialWell: { qGrid: number[]; uEff: number[]; totalEnergy: number }
  constraintGauges: Array<{ id: string; label: string; values: number[]; criticalThreshold: number; eventTime?: number | null; eventLabel?: string }>
  eomLatexByFrame: Record<string, string>
}

export function FramePhaseSync({
  systemId = 'bead_hoop',
  omega = 4.2,
}: {
  systemId?: 'bead_hoop' | 'crossed_eb'
  omega?: number
}) {
  const [sys, setSys] = useState<'bead_hoop' | 'crossed_eb'>(systemId)
  const [wParam, setWParam] = useState(omega)
  const [data, setData] = useState<MechanicsData | null>(null)
  const [frame, setFrame] = useState<FrameMode>('rotating')
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(true)

  useEffect(() => {
    let dead = false
    const timer = window.setTimeout(() => {
      api.neuroMechanics({ system_id: sys, params: sys === 'bead_hoop' ? { omega: wParam } : {} })
        .then((res) => {
          if (dead) return
          const d = res as MechanicsData
          setData(d)
          setFrame((cur) => (d.availableFrames.includes(cur) ? cur : (d.availableFrames[0] ?? 'lab')))
          setIdx(0)
        })
        .catch(() => {})
    }, 110)
    return () => { dead = true; window.clearTimeout(timer) }
  }, [sys, wParam])

  useEffect(() => {
    if (!playing || !data?.trajectory.t.length) return
    const id = window.setInterval(() => {
      setIdx((i) => (i + 1) % data.trajectory.t.length)
    }, 45)
    return () => window.clearInterval(id)
  }, [playing, data])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'f' || e.key === 'F') {
        if (!data) return
        setFrame((cur) => {
          const a = data.availableFrames
          return a[(a.indexOf(cur) + 1) % a.length] ?? cur
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [data])

  if (!data) return <div className="ns-card"><span className="ns-kicker">Compiling SymPy Lagrangian mechanics…</span></div>

  const pts = data.trajectory.realSpaceByFrame[frame] ?? []
  const curPt = pts[idx] ?? [0, 0]
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const xMin = Math.min(...xs, -1.2), xMax = Math.max(...xs, 1.2)
  const yMin = Math.min(...ys, -1.2), yMax = Math.max(...ys, 1.2)
  const rSx = (x: number) => 22 + ((x - xMin) / (xMax - xMin || 1)) * 216
  const rSy = (y: number) => 178 - ((y - yMin) / (yMax - yMin || 1)) * 156
  const trail = pts.slice(0, idx + 1).map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${rSx(x).toFixed(1)},${rSy(y).toFixed(1)}`).join(' ')

  const q = data.trajectory.q
  const qd = data.trajectory.qDot
  const qMin = Math.min(...q, -1), qMax = Math.max(...q, 1)
  const qdMin = Math.min(...qd, -1), qdMax = Math.max(...qd, 1)
  const pSx = (v: number) => 22 + ((v - qMin) / (qMax - qMin || 1)) * 216
  const pSy = (v: number) => 178 - ((v - qdMin) / (qdMax - qdMin || 1)) * 156
  const phasePath = q.map((v, i) => `${i === 0 ? 'M' : 'L'}${pSx(v).toFixed(1)},${pSy(qd[i]).toFixed(1)}`).join(' ')

  const gauge = data.constraintGauges[0]
  const gVal = gauge?.values[idx] ?? 0

  return (
    <div className="ns-card" data-testid="frame-phase-sync">
      <div className="ns-head">
        <span className="ns-kicker">{data.title}</span>
        <div className="ns-actions">
          <button type="button" className={`ns-btn ${sys === 'bead_hoop' ? 'ns-btn-primary' : ''}`} onClick={() => setSys('bead_hoop')}>Bead on Hoop</button>
          <button type="button" className={`ns-btn ${sys === 'crossed_eb' ? 'ns-btn-primary' : ''}`} onClick={() => setSys('crossed_eb')}>Crossed E⊥B</button>
          <button
            type="button"
            className="ns-btn"
            data-testid="frame-toggle-btn"
            onClick={() => {
              const a = data.availableFrames
              setFrame(a[(a.indexOf(frame) + 1) % a.length] ?? frame)
            }}
          >
            Frame: {frame.toUpperCase()} (F)
          </button>
          <button type="button" className="ns-btn" onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
        </div>
      </div>

      {sys === 'bead_hoop' && (
        <div className="ns-slider-row">
          <span>Spin ω = {wParam.toFixed(1)} rad/s (ω_c = 3.13)</span>
          <input type="range" min={1.0} max={6.5} step={0.1} value={wParam} onChange={(e) => setWParam(Number(e.target.value))} />
        </div>
      )}

      <div className="ns-split-2">
        <div>
          <div className="ns-sublabel">REAL SPACE ({frame.toUpperCase()} FRAME)</div>
          <svg className="mui-plot" viewBox="0 0 260 200">
            <line x1={22} y1={178} x2={238} y2={178} stroke="var(--line)" />
            <line x1={22} y1={22} x2={22} y2={178} stroke="var(--line)" />
            <path d={trail} fill="none" stroke="var(--ed-accent)" strokeWidth="2" opacity="0.7" />
            {(() => {
              const vf = data.trajectory.vectorsByFrame?.[frame]
              const rv = vf?.real?.[idx]
              const pv = vf?.pseudo?.[idx]
              const cx = rSx(curPt[0]), cy = rSy(curPt[1])
              return (
                <>
                  {rv && Math.hypot(rv[0], rv[1]) > 0.05 && (
                    <line x1={cx} y1={cy} x2={cx + Math.max(-42, Math.min(42, rv[0] * 3.5))} y2={cy - Math.max(-42, Math.min(42, rv[1] * 3.5))} stroke="var(--ed-accent)" strokeWidth="2" />
                  )}
                  {pv && Math.hypot(pv[0], pv[1]) > 0.05 && (
                    <line x1={cx} y1={cy} x2={cx + Math.max(-42, Math.min(42, pv[0] * 3.5))} y2={cy - Math.max(-42, Math.min(42, pv[1] * 3.5))} stroke="var(--ed-danger)" strokeWidth="2" strokeDasharray="3 2" />
                  )}
                </>
              )
            })()}
            <circle cx={rSx(curPt[0])} cy={rSy(curPt[1])} r="5.5" fill="var(--ink)" />
          </svg>
        </div>
        <div>
          <div className="ns-sublabel">PHASE PORTRAIT (q, q̇) · CLICK TO SCRUB</div>
          <svg
            className="mui-plot"
            viewBox="0 0 260 200"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)))
              setPlaying(false)
              setIdx(Math.floor(frac * (q.length - 1)))
            }}
          >
            <line x1={22} y1={178} x2={238} y2={178} stroke="var(--line)" />
            <line x1={22} y1={22} x2={22} y2={178} stroke="var(--line)" />
            <path d={phasePath} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="3 2" />
            <circle cx={pSx(q[idx] ?? 0)} cy={pSy(qd[idx] ?? 0)} r="5" fill="var(--ed-danger)" />
          </svg>
        </div>
      </div>

      {data.eomLatexByFrame?.[frame] && (
        <div className="ns-eom">
          <span className="ns-sublabel" style={{ margin: 0 }}>EOM ({frame.toUpperCase()}):</span>{' '}
          <code>{data.eomLatexByFrame[frame]}</code>
        </div>
      )}
      {gauge && (
        <div className="ns-diff-bar">
          <strong>{gauge.label}:</strong> {gVal.toFixed(2)} · <span>{gauge.eventLabel}</span> · <code>t = {(data.trajectory.t[idx] ?? 0).toFixed(2)}s</code>
        </div>
      )}
    </div>
  )
}

// ---------------- 3. VariantMatrix ----------------

export interface VariantMatrixSpec {
  id: string
  title: string
  subject: string
  rowAxisLabel: string
  rowHeaders: [string, string]
  colAxisLabel: string
  colHeaders: [string, string]
  cells: Array<{
    rowIdx: number
    colIdx: number
    title: string
    visualSpec: { type: string; value: string }
    observableMetrics: Array<{ label: string; value: string }>
    outcomeLabel: string
    isMaskedTarget?: boolean
  }>
  justificationMenu: Array<{ id: string; label: string; isCorrect: boolean; explanation: string }>
  perturbation?: { id: string; label: string; range: [number, number, number]; value: number }
}

export function VariantMatrix({ matrix }: { matrix?: VariantMatrixSpec }) {
  const [list, setList] = useState<VariantMatrixSpec[]>(matrix ? [matrix] : [])
  const [selIdx, setSelIdx] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [perturbVal, setPerturbVal] = useState<number>(1100)

  useEffect(() => {
    if (matrix) return
    let dead = false
    api.neuroVariantMatrices().then((r) => {
      if (dead) return
      setList(r.matrices)
      if (r.matrices[0]?.perturbation) setPerturbVal(r.matrices[0].perturbation.value)
    }).catch(() => {})
    return () => { dead = true }
  }, [matrix])

  const active = list[selIdx]

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (['1', '2', '3', '4'].includes(e.key)) {
        const item = active.justificationMenu[Number(e.key) - 1]
        if (item) setPicked(item.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  if (!active) return <div className="ns-card"><span className="ns-kicker">Loading 2×2 Variation Matrices…</span></div>
  const chosen = active.justificationMenu.find((j) => j.id === picked)

  return (
    <div className="ns-card" data-testid="variant-matrix">
      <div className="ns-head">
        <span className="ns-kicker">{active.subject} · {active.title}</span>
        {list.length > 1 && (
          <div className="ns-actions">
            {list.map((m, i) => (
              <button
                key={m.id}
                type="button"
                className={`ns-btn ${i === selIdx ? 'ns-btn-primary' : ''}`}
                onClick={() => {
                  setSelIdx(i)
                  setPicked(null)
                  if (m.perturbation) setPerturbVal(m.perturbation.value)
                }}
              >
                {m.id === 'cft_spin' ? 'CFT Δ₀ vs P' : m.id === 'sn2_e2' ? 'SN2 vs E2' : 'Ellingham'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="ns-matrix-wrap"><div className="ns-matrix-grid">
        <div className="ns-matrix-corner">{active.rowAxisLabel} ↓ / {active.colAxisLabel} →</div>
        <div className="ns-matrix-colhead">{active.colHeaders[0]}</div>
        <div className="ns-matrix-colhead">{active.colHeaders[1]}</div>

        {[0, 1].map((rIdx) => (
          <React.Fragment key={rIdx}>
            <div className="ns-matrix-rowhead">{active.rowHeaders[rIdx]}</div>
            {[0, 1].map((cIdx) => {
              const cell = active.cells.find((c) => c.rowIdx === rIdx && c.colIdx === cIdx)
              if (!cell) return <div key={cIdx} className="ns-matrix-cell" />
              const masked = cell.isMaskedTarget && !picked
              return (
                <div key={cIdx} className={`ns-matrix-cell ${cell.isMaskedTarget ? 'is-target' : ''}`}>
                  <div className="ns-cell-title">{cell.title}</div>
                  {masked ? (
                    <div className="ns-cell-mask">PREDICT BELOW (KEYS 1–4)</div>
                  ) : (
                    <>
                      <div className="ns-cell-outcome">{cell.outcomeLabel}</div>
                      <div className="ns-cell-metrics">
                        {cell.observableMetrics.map((m, mi) => <span key={mi}>{m.label}: <b>{m.value}</b></span>)}
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </React.Fragment>
        ))}
      </div></div>

      <div className="ns-just-list">
        {active.justificationMenu.map((j, i) => (
          <button
            key={j.id}
            type="button"
            data-testid={`variant-choice-${j.id}`}
            className={`ns-just-btn ${picked === j.id ? (j.isCorrect ? 'is-ok' : 'is-bad') : ''}`}
            onClick={() => setPicked(j.id)}
          >
            <kbd>{i + 1}</kbd> {j.label}
          </button>
        ))}
      </div>

      {chosen && (
        <div className="ns-diff-bar">
          <strong>{chosen.isCorrect ? 'Causal Mechanism Verified:' : 'Counter-Check:'}</strong> {chosen.explanation}
        </div>
      )}

      {picked && active.perturbation && (
        <div className="ns-slider-row">
          <span>
            {active.perturbation.label}: <b>{perturbVal}</b>
            {active.id === 'ellingham_fe' && (perturbVal > 983 ? ' → C → CO wins (T > 983 K)' : ' → CO → CO₂ wins (T < 983 K)')}
            {active.id === 'cft_spin' && (perturbVal > 1.0 ? ' → Low-Spin (Δ₀ > P)' : ' → High-Spin (Δ₀ < P)')}
          </span>
          <input
            type="range"
            min={active.perturbation.range[0]}
            max={active.perturbation.range[1]}
            step={active.perturbation.range[2]}
            value={perturbVal}
            onChange={(e) => setPerturbVal(Number(e.target.value))}
          />
        </div>
      )}
    </div>
  )
}

// ---------------- 4. MolMechanismBench ----------------

export function MolMechanismBench({ initialMode = 'curved_arrow' }: { initialMode?: 'curved_arrow' | 'conformer_scan' }) {
  const [mode, setMode] = useState<'curved_arrow' | 'conformer_scan'>(initialMode)
  const [scenario, setScenario] = useState<'sn2_ch3br' | 'carbocation_shift'>('sn2_ch3br')
  const [arrows, setArrows] = useState<Array<{ sourceType: string; sourceIdx: number; targetType: string; targetIdx: number; moveType: string }>>([])
  const [verdict, setVerdict] = useState<{ valid: boolean; causalHint?: string; violation?: string; nextIntermediateSmiles?: string } | null>(null)

  const [mol, setMol] = useState<'butane' | 'ethylene_glycol' | 'cyclohexane_e2'>('butane')
  const [frames, setFrames] = useState<Array<{ dihedralDeg: number; mmffEnergyKcal: number; stericClashes: number[][]; antiPeriplanarPairs: number[][] }>>([])
  const [degIdx, setDegIdx] = useState(36) // 180 deg anti

  useEffect(() => {
    if (mode !== 'conformer_scan') return
    let dead = false
    api.neuroMolConformer(mol).then((r) => {
      if (dead) return
      setFrames(r.frames)
      setDegIdx(36)
    }).catch(() => {})
    return () => { dead = true }
  }, [mode, mol])

  const checkArrows = async () => {
    const res = await api.neuroMolArrows({ scenario, arrows })
    setVerdict(res)
  }

  const curFrame = frames[degIdx]
  const deg = curFrame?.dihedralDeg ?? 180
  const rad = (deg * Math.PI) / 180
  const isAntiE2 = (curFrame?.antiPeriplanarPairs?.length ?? 0) > 0
  const hasClash = (curFrame?.stericClashes?.length ?? 0) > 0

  return (
    <div className="ns-card" data-testid="mol-bench">
      <div className="ns-head">
        <span className="ns-kicker">ORGANIC MECHANISM & CONFORMER WORKBENCH</span>
        <div className="ns-actions">
          <button type="button" className={`ns-btn ${mode === 'curved_arrow' ? 'ns-btn-primary' : ''}`} onClick={() => setMode('curved_arrow')}>Forward Arrows</button>
          <button type="button" className={`ns-btn ${mode === 'conformer_scan' ? 'ns-btn-primary' : ''}`} onClick={() => setMode('conformer_scan')}>Newman + MMFF94</button>
        </div>
      </div>

      {mode === 'curved_arrow' ? (
        <div>
          <div className="ns-actions" style={{ marginBottom: 8 }}>
            <button type="button" className={`ns-btn ${scenario === 'sn2_ch3br' ? 'ns-btn-primary' : ''}`} onClick={() => { setScenario('sn2_ch3br'); setArrows([]); setVerdict(null) }}>HO⁻ + CH₃–Br (Product Hidden)</button>
            <button type="button" className={`ns-btn ${scenario === 'carbocation_shift' ? 'ns-btn-primary' : ''}`} onClick={() => { setScenario('carbocation_shift'); setArrows([]); setVerdict(null) }}>2° Carbocation Shift</button>
          </div>
          <svg className="mui-plot" viewBox="0 0 380 120" style={{ marginBottom: 8 }}>
            <defs>
              <marker id="ns-arrow-ok" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ed-accent)" />
              </marker>
            </defs>
            {scenario === 'sn2_ch3br' ? (
              <>
                <text x={58} y={66} textAnchor="middle" fontSize="15" fontFamily="var(--mono)" fill="var(--ink)">HO⁻</text>
                <circle cx={78} cy={52} r="2.2" fill="var(--ed-accent)" /><circle cx={78} cy={60} r="2.2" fill="var(--ed-accent)" />
                <text x={180} y={66} textAnchor="middle" fontSize="15" fontFamily="var(--mono)" fill={verdict && !verdict.valid ? 'var(--ed-danger)' : 'var(--ink)'}>CH₃</text>
                <line x1={204} y1={61} x2={268} y2={61} stroke="var(--ink)" strokeWidth="2.2" />
                <text x={290} y={66} textAnchor="middle" fontSize="15" fontFamily="var(--mono)" fill="var(--ink)">Br</text>
                {arrows.some((a) => a.sourceType === 'lone_pair') && (
                  <path d="M 84 52 Q 130 16 170 48" fill="none" stroke="var(--ed-accent)" strokeWidth="2.2" markerEnd="url(#ns-arrow-ok)" />
                )}
                {arrows.some((a) => a.sourceType === 'bond') && (
                  <path d="M 236 58 Q 262 24 286 48" fill="none" stroke="var(--ed-accent)" strokeWidth="2.2" markerEnd="url(#ns-arrow-ok)" />
                )}
                <text x={190} y={106} textAnchor="middle" fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">
                  {arrows.length === 0 ? 'Add curved arrows to push electron pairs (source → sink)' : `${arrows.length} curved arrow(s) staged`}
                </text>
              </>
            ) : (
              <>
                <text x={92} y={66} textAnchor="middle" fontSize="14" fontFamily="var(--mono)" fill="var(--ink)">(CH₃)₂C</text>
                <line x1={126} y1={61} x2={126} y2={30} stroke="var(--ink)" strokeWidth="2" />
                <text x={126} y={24} textAnchor="middle" fontSize="13" fontFamily="var(--mono)" fill="var(--ed-accent)">H</text>
                <line x1={134} y1={61} x2={212} y2={61} stroke="var(--ink)" strokeWidth="2.2" />
                <text x={252} y={66} textAnchor="middle" fontSize="14" fontFamily="var(--mono)" fill="var(--ed-danger)">C⁺H–CH₃</text>
                {arrows.some((a) => a.sourceType === 'bond') && (
                  <path d="M 129 44 Q 186 14 236 48" fill="none" stroke="var(--ed-accent)" strokeWidth="2.2" markerEnd="url(#ns-arrow-ok)" />
                )}
                <text x={190} y={106} textAnchor="middle" fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">
                  1,2-Hydride shift: 2° carbocation → 3° carbocation
                </text>
              </>
            )}
          </svg>
          <div className="ns-arrow-palette">
            {scenario === 'sn2_ch3br' ? (
              <>
                <button type="button" className="ns-btn" onClick={() => setArrows((a) => [...a, { sourceType: 'lone_pair', sourceIdx: 0, targetType: 'atom', targetIdx: 1, moveType: 'two_electron' }])}>
                  + Arrow: HO⁻ (LP) → C
                </button>
                <button type="button" className="ns-btn" onClick={() => setArrows((a) => [...a, { sourceType: 'bond', sourceIdx: 1, targetType: 'atom', targetIdx: 2, moveType: 'two_electron' }])}>
                  + Arrow: C–Br (σ bond) → Br
                </button>
              </>
            ) : (
              <button type="button" className="ns-btn" onClick={() => setArrows((a) => [...a, { sourceType: 'bond', sourceIdx: 1, targetType: 'atom', targetIdx: 2, moveType: 'two_electron' }])}>
                + Arrow: Adjacent C–H (σ) → C⁺ (empty p)
              </button>
            )}
            <button type="button" className="ns-btn" onClick={() => { setArrows([]); setVerdict(null) }}>Reset</button>
            <button type="button" className="ns-btn ns-btn-primary" data-testid="mol-validate-btn" onClick={() => void checkArrows()}>Validate Electron Accounting ({arrows.length})</button>
          </div>
          {verdict && (
            <div className={`ns-diff-bar ${verdict.valid ? 'is-ok' : 'is-bad'}`}>
              <strong>{verdict.valid ? 'Step Validated:' : `Violation (${verdict.violation}):`}</strong> {verdict.causalHint}
              {verdict.nextIntermediateSmiles && <code> → {verdict.nextIntermediateSmiles}</code>}
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="ns-actions" style={{ marginBottom: 8 }}>
            <button type="button" className={`ns-btn ${mol === 'butane' ? 'ns-btn-primary' : ''}`} onClick={() => setMol('butane')}>n-Butane</button>
            <button type="button" className={`ns-btn ${mol === 'ethylene_glycol' ? 'ns-btn-primary' : ''}`} onClick={() => setMol('ethylene_glycol')}>Ethylene Glycol (Gauche H-Bond)</button>
            <button type="button" className={`ns-btn ${mol === 'cyclohexane_e2' ? 'ns-btn-primary' : ''}`} onClick={() => setMol('cyclohexane_e2')}>Cyclohexane Anti-Periplanar E2</button>
            <button type="button" className="ns-btn" onClick={() => setDegIdx((i) => (i + 36) % 72)}>Flip +180°</button>
          </div>
          <div className="ns-split-2">
            <svg className="mui-plot" viewBox="0 0 220 180">
              <circle cx={110} cy={90} r={34} fill="none" stroke="var(--line-strong)" strokeWidth="2" />
              {/* Back carbon substituents */}
              {[0, 120, 240].map((a, i) => {
                const ar = ((a - 90) * Math.PI) / 180
                return (
                  <g key={`b-${i}`}>
                    <line x1={110 + 34 * Math.cos(ar)} y1={90 + 34 * Math.sin(ar)} x2={110 + 62 * Math.cos(ar)} y2={90 + 62 * Math.sin(ar)} stroke="var(--muted)" strokeWidth="2" />
                    <text x={110 + 73 * Math.cos(ar)} y={90 + 73 * Math.sin(ar) + 4} textAnchor="middle" fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">
                      {i === 0 ? (mol === 'cyclohexane_e2' ? 'Br' : mol === 'ethylene_glycol' ? 'OH' : 'CH₃') : 'H'}
                    </text>
                  </g>
                )
              })}
              {/* Front carbon substituents rotated by dihedral */}
              {[0, 120, 240].map((a, i) => {
                const ar = rad + ((a - 90) * Math.PI) / 180
                const col = i === 0 ? (hasClash ? 'var(--ed-danger)' : 'var(--ed-accent)') : 'var(--ink)'
                return (
                  <g key={`f-${i}`}>
                    <line x1={110} y1={90} x2={110 + 56 * Math.cos(ar)} y2={90 + 56 * Math.sin(ar)} stroke={col} strokeWidth="2.4" />
                    <text x={110 + 68 * Math.cos(ar)} y={90 + 68 * Math.sin(ar) + 4} textAnchor="middle" fontSize="10.5" fontFamily="var(--mono)" fill={col}>
                      {i === 0 ? (mol === 'cyclohexane_e2' ? 'Hβ' : mol === 'ethylene_glycol' ? 'OH' : 'CH₃') : 'H'}
                    </text>
                  </g>
                )
              })}
            </svg>
            <svg className="mui-plot" viewBox="0 0 260 180">
              <line x1={24} y1={154} x2={244} y2={154} stroke="var(--line-strong)" />
              <line x1={24} y1={20} x2={24} y2={154} stroke="var(--line-strong)" />
              <line x1={24 + 0.5 * 220} y1={24} x2={24 + 0.5 * 220} y2={154} stroke="var(--line)" strokeDasharray="3 3" />
              <text x={24 + 0.5 * 220} y={168} textAnchor="middle" fontSize="9.5" fontFamily="var(--mono)" fill="var(--muted)">180° (anti)</text>
              {(() => {
                const maxE = Math.max(4.5, ...frames.map((f) => f.mmffEnergyKcal))
                return (
                  <>
                    {frames.length > 0 && (
                      <path
                        d={frames.map((f, i) => `${i === 0 ? 'M' : 'L'}${(24 + (f.dihedralDeg / 360) * 220).toFixed(1)},${(154 - (f.mmffEnergyKcal / maxE) * 120).toFixed(1)}`).join(' ')}
                        fill="none"
                        stroke="var(--ed-accent)"
                        strokeWidth="2.2"
                      />
                    )}
                    {curFrame && (
                      <circle cx={24 + (curFrame.dihedralDeg / 360) * 220} cy={154 - (curFrame.mmffEnergyKcal / maxE) * 120} r="5" fill={hasClash ? 'var(--ed-danger)' : 'var(--ink)'} />
                    )}
                  </>
                )
              })()}
              <text x={244} y={16} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill="var(--ink)">
                φ = {deg}° · E = {(curFrame?.mmffEnergyKcal ?? 0).toFixed(2)} kcal/mol
              </text>
            </svg>
          </div>
          <div className="ns-slider-row">
            <span>Dihedral φ = {deg}° {hasClash ? '· Steric Clash' : ''} {isAntiE2 ? '· 180° Anti-Periplanar E2 Ready' : ''}</span>
            <input type="range" min={0} max={71} value={degIdx} onChange={(e) => setDegIdx(Number(e.target.value))} />
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- 5. DualInvariantCanvas ----------------

export function DualInvariantCanvas({ initialMode = 'algebraic_geometric' }: { initialMode?: 'algebraic_geometric' | 'webgpu_field' }) {
  const [mode, setMode] = useState<'algebraic_geometric' | 'webgpu_field'>(initialMode)
  // 2x2 Matrix columns e1', e2' for Algebraic-Geometric Duality (Shift locks det(A) = 1!)
  const [e1, setE1] = useState<[number, number]>([1.5, 0.4])
  const [e2, setE2] = useState<[number, number]>([0.3, 1.2])
  const [drag, setDrag] = useState<'e1' | 'e2' | null>(null)
  const [detLocked, setDetLocked] = useState(false)

  // Wave Interference / YDSE Slit & Dielectric Slab Tank
  const [slitD, setSlitD] = useState(36)
  const [slabPhase, setSlabPhase] = useState(0.0)
  const [probeY, setProbeY] = useState(0.5)
  const waveCanvasRef = useRef<HTMLCanvasElement>(null)

  const det = e1[0] * e2[1] - e1[1] * e2[0]
  const trace = e1[0] + e2[1]
  const disc = trace * trace - 4 * det

  useEffect(() => {
    if (mode !== 'webgpu_field') return
    const c = waveCanvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    let raf = 0
    let phase = 0
    const W = 240
    const H = 140
    c.width = W
    c.height = H
    const img = ctx.createImageData(W, H)

    const tick = () => {
      phase += 0.16
      const s1y = H / 2 - slitD / 2
      const s2y = H / 2 + slitD / 2
      const k = 0.42
      const d = img.data
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const r1 = Math.hypot(x - 18, y - s1y)
          const r2 = Math.hypot(x - 18, y - s2y)
          const u = (Math.sin(k * r1 - phase + slabPhase) / Math.sqrt(r1 + 8) + Math.sin(k * r2 - phase) / Math.sqrt(r2 + 8)) * 4.2
          const v = Math.max(-1, Math.min(1, u))
          const idx = (y * W + x) * 4
          // Meadow Paper restrained two-tone wave shading (sage positive, warm terracotta negative)
          if (v >= 0) {
            d[idx] = Math.round(248 - v * 190)
            d[idx + 1] = Math.round(247 - v * 130)
            d[idx + 2] = Math.round(242 - v * 160)
          } else {
            const a = -v
            d[idx] = Math.round(248 - a * 68)
            d[idx + 1] = Math.round(247 - a * 180)
            d[idx + 2] = Math.round(242 - a * 195)
          }
          d[idx + 3] = 255
        }
      }
      ctx.putImageData(img, 0, 0)
      // Draw probe crosshair on screen edge
      const py = probeY * H
      ctx.strokeStyle = '#18241C'
      ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(W - 14, py); ctx.lineTo(W, py); ctx.stroke()
      ctx.beginPath(); ctx.arc(W - 8, py, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#B42318'; ctx.fill()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [mode, slitD, slabPhase, probeY])

  const onSvgMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.max(-2.9, Math.min(2.9, (((e.clientX - r.left) / r.width) * 340 - 170) / 52))
    const y = Math.max(-1.8, Math.min(1.8, (105 - ((e.clientY - r.top) / r.height) * 210) / 52))
    setDetLocked(e.shiftKey)
    if (drag === 'e1') {
      if (e.shiftKey && Math.abs(e2[1]) > 0.15) {
        // Project onto det(A) = 1 manifold: x*e2y - y*e2x = 1 => x = (1 + y*e2x)/e2y
        setE1([(1 + y * e2[0]) / e2[1], y])
      } else {
        setE1([x, y])
      }
    } else {
      if (e.shiftKey && Math.abs(e1[0]) > 0.15) {
        setE2([x, (1 + e1[1] * x) / e1[0]])
      } else {
        setE2([x, y])
      }
    }
  }

  const pyScreen = (probeY - 0.5) * 140
  const r1p = Math.hypot(222, pyScreen + slitD / 2)
  const r2p = Math.hypot(222, pyScreen - slitD / 2)
  const dPhi = (0.42 * (r1p - r2p) + slabPhase)
  const intensity = Math.pow(Math.cos(dPhi / 2), 2)

  return (
    <div className="ns-card" data-testid="dual-canvas">
      <div className="ns-head">
        <span className="ns-kicker">ALGEBRAIC–GEOMETRIC DUALITY & WAVE TANK</span>
        <div className="ns-actions">
          <button type="button" className={`ns-btn ${mode === 'algebraic_geometric' ? 'ns-btn-primary' : ''}`} onClick={() => setMode('algebraic_geometric')}>2×2 Matrix Duality (⇧ Lock det=1)</button>
          <button type="button" className={`ns-btn ${mode === 'webgpu_field' ? 'ns-btn-primary' : ''}`} onClick={() => setMode('webgpu_field')}>YDSE Wave & Slab Tank</button>
        </div>
      </div>

      {mode === 'algebraic_geometric' ? (
        <div>
          <div className="ns-diff-bar">
            <strong>det(A) = {det.toFixed(2)}</strong> {detLocked ? '◆ LOCKED' : ''} · <strong>tr(A) = {trace.toFixed(2)}</strong> · <strong>Rank: {Math.abs(det) < 0.05 ? '1 (Singular!)' : '2'}</strong> · <span>{disc >= 0 ? 'Real eigenvalues' : 'Complex rotation'}</span>
            <button type="button" className="ns-btn" style={{ marginLeft: 'auto' }} data-testid="dual-reset-btn" onClick={() => { setE1([1.5, 0.4]); setE2([0.3, 1.2]) }}>Reset</button>
          </div>
          <svg
            className="mui-plot"
            viewBox="0 0 340 210"
            style={{ touchAction: 'none' }}
            onPointerMove={onSvgMove}
            onPointerUp={() => { setDrag(null); setDetLocked(false) }}
            onPointerCancel={() => { setDrag(null); setDetLocked(false) }}
          >
            <line x1={16} y1={105} x2={324} y2={105} stroke="var(--line-strong)" />
            <line x1={170} y1={14} x2={170} y2={196} stroke="var(--line-strong)" />
            {/* Reference unit square */}
            <rect x={170} y={105 - 52} width={52} height={52} fill="none" stroke="var(--muted)" strokeDasharray="3 3" opacity="0.45" />
            {/* Transformed unit square parallelogram */}
            <polygon
              points={`170,105 ${170 + e1[0] * 52},${105 - e1[1] * 52} ${170 + (e1[0] + e2[0]) * 52},${105 - (e1[1] + e2[1]) * 52} ${170 + e2[0] * 52},${105 - e2[1] * 52}`}
              fill={det >= 0 ? 'var(--ed-accent)' : 'var(--ed-danger)'}
              fillOpacity="0.18"
              stroke={det >= 0 ? 'var(--ed-accent)' : 'var(--ed-danger)'}
              strokeWidth="1.4"
            />
            <line x1={170} y1={105} x2={170 + e1[0] * 52} y2={105 - e1[1] * 52} stroke="var(--ed-accent)" strokeWidth="2.4" />
            <line x1={170} y1={105} x2={170 + e2[0] * 52} y2={105 - e2[1] * 52} stroke="var(--ed-danger)" strokeWidth="2.4" />
            <circle cx={170 + e1[0] * 52} cy={105 - e1[1] * 52} r="7" fill="var(--ed-accent)" style={{ cursor: 'grab' }} onPointerDown={(e) => { (e.currentTarget.ownerSVGElement as SVGSVGElement)?.setPointerCapture(e.pointerId); setDrag('e1') }} />
            <text x={170 + e1[0] * 52 + 10} y={105 - e1[1] * 52 + 4} fontSize="10" fontFamily="var(--mono)" fill="var(--ed-accent)">e₁′</text>
            <circle cx={170 + e2[0] * 52} cy={105 - e2[1] * 52} r="7" fill="var(--ed-danger)" style={{ cursor: 'grab' }} onPointerDown={(e) => { (e.currentTarget.ownerSVGElement as SVGSVGElement)?.setPointerCapture(e.pointerId); setDrag('e2') }} />
            <text x={170 + e2[0] * 52 + 10} y={105 - e2[1] * 52 + 4} fontSize="10" fontFamily="var(--mono)" fill="var(--ed-danger)">e₂′</text>
          </svg>
        </div>
      ) : (
        <div>
          <canvas
            ref={waveCanvasRef}
            data-testid="wave-tank-canvas"
            className="mui-canvas"
            style={{ width: '100%', height: 180, borderRadius: 6, cursor: 'ns-resize' }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return
              const r = e.currentTarget.getBoundingClientRect()
              setProbeY(Math.max(0.05, Math.min(0.95, (e.clientY - r.top) / r.height)))
            }}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setProbeY(Math.max(0.05, Math.min(0.95, (e.clientY - r.top) / r.height)))
            }}
          />
          <div className="ns-slider-row">
            <span>Slit d = {slitD}px</span>
            <input type="range" min={14} max={74} value={slitD} onChange={(e) => setSlitD(Number(e.target.value))} />
            <span>Slab (μ−1)t phase = {slabPhase.toFixed(2)} rad</span>
            <input type="range" min={-3.14} max={3.14} step={0.1} value={slabPhase} onChange={(e) => setSlabPhase(Number(e.target.value))} />
          </div>
          <div className="ns-diff-bar">
            <strong>Screen Probe:</strong> Δφ = {dPhi.toFixed(2)} rad · Relative Intensity <b>I / I₀ = {intensity.toFixed(2)}</b> (click/drag tank vertically to move probe)
          </div>
        </div>
      )}
    </div>
  )
}
