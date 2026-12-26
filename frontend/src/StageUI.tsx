/**
 * Composable JSX Primitive Runtime (OpenAI Intelligent UI pattern for Meadow Tutor).
 * Compiles compact `ui` JSX+JS snippets via Sucrase into a locked React component scope with:
 * - Pre-compile LLM JSX sanitizer + silent 1-shot self-healing auto-repair
 * - Auto-tweening `useStageParam` synced to Voice Director `[animate:var a->b]` cues
 * - Precision `Plot` with live (x, y) + instantaneous tangent line & slope `dy/dx`
 * - Tactile `Slider` with click-to-type numeric entry & double-click reset
 * - 12 Meadow-Paper-styled primitives, bi-directional `reportState`, and click-to-ask
 */
import React, { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { transform } from 'sucrase'
import { Tex } from './Tex'

export type StageCue = { kind: string; arg: string }

export interface StageUIProps {
  code: string
  live?: boolean
  cue?: StageCue | null
  onAsk?: (prompt: string) => void
  onStateChange?: (state: Record<string, unknown>) => void
}

// ---------------- Cue-Driven Auto-Tweening Hook ----------------

const StageCueContext = createContext<StageCue | null>(null)

export function parseAnimateCue(cue: StageCue | null | undefined): { name: string; from: number; to: number } | null {
  if (!cue || cue.kind !== 'animate') return null
  const m = cue.arg.trim().match(/^([a-zA-Z_][\w]*)\s+(-?\d+(?:\.\d+)?)\s*(?:->|→|to)\s*(-?\d+(?:\.\d+)?)$/i)
  if (!m) return null
  return { name: m[1], from: parseFloat(m[2]), to: parseFloat(m[3]) }
}

export function useStageParam(name: string, initial: number, durationMs = 900): [number, (v: number) => void] {
  const cue = useContext(StageCueContext)
  const [val, setVal] = useState<number>(initial)
  const rafRef = useRef<number>(0)

  const setManual = useCallback((next: number) => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    setVal(next)
  }, [])

  useEffect(() => {
    const parsed = parseAnimateCue(cue)
    if (!parsed || parsed.name.toLowerCase() !== name.toLowerCase()) return
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    const { from, to } = parsed
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(120, durationMs))
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      setVal(from + (to - from) * ease)
      if (t < 1) rafRef.current = requestAnimationFrame(tick)
      else rafRef.current = 0
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [cue, name, durationMs])

  return [val, setManual]
}

// ---------------- 12 Opinionated Meadow Paper Primitives ----------------

function Stage({ title, subtitle, children }: { title?: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mui-stage">
      {(title || subtitle) && (
        <div className="mui-stage-head">
          {title && <h3 className="mui-stage-title">{title}</h3>}
          {subtitle && <div className="mui-stage-sub">{subtitle}</div>}
        </div>
      )}
      <div className="mui-stage-body">{children}</div>
    </div>
  )
}

function Split({ children, ratio = '1fr 1fr' }: { children?: React.ReactNode; ratio?: string }) {
  return <div className="mui-split" style={{ gridTemplateColumns: ratio }}>{children}</div>
}

function Slider({
  label, value, min = 0, max = 100, step = 1, unit = '', onChange,
}: {
  label: string; value: number; min?: number; max?: number; step?: number; unit?: string; onChange: (v: number) => void
}) {
  const initialRef = useRef(value)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const safeVal = Number.isFinite(value) ? value : min
  const pct = Math.max(0, Math.min(100, ((safeVal - min) / (max - min || 1)) * 100))

  const commit = () => {
    const n = parseFloat(draft)
    if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)))
    setEditing(false)
  }

  return (
    <label className="mui-slider">
      <div className="mui-slider-row">
        <span onDoubleClick={() => onChange(initialRef.current)} title="Double-click to reset">{label}</span>
        {editing ? (
          <input
            type="number"
            className="mui-slider-num"
            autoFocus
            value={draft}
            min={min}
            max={max}
            step={step}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setEditing(false) }}
          />
        ) : (
          <strong
            className="mui-slider-val"
            title="Click to type an exact value"
            onClick={(e) => { e.preventDefault(); setDraft(String(Number(safeVal.toFixed(3)))); setEditing(true) }}
          >
            {Number(safeVal.toFixed(3))}{unit}
          </strong>
        )}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={safeVal}
        style={{ background: `linear-gradient(to right, var(--ed-accent) ${pct}%, var(--line) ${pct}%)` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  )
}

function Formula({
  tex, label, highlight, onTermClick,
}: {
  tex: string; label?: string; highlight?: string; onTermClick?: (term: string) => void
}) {
  const cue = useContext(StageCueContext)
  const cueLit = cue && (cue.kind === 'focus' || cue.kind === 'highlight') &&
    (cue.arg.toLowerCase().includes('formula') || (label && cue.arg.toLowerCase().includes(label.toLowerCase())))
  return (
    <div
      className={`mui-formula${highlight || cueLit ? ' is-lit' : ''}`}
      onClick={() => onTermClick?.(highlight || tex)}
      title={onTermClick ? 'Click to ask why this formula works' : undefined}
    >
      {label && <div className="mui-formula-label">{label}</div>}
      <div className="mui-formula-math"><Tex display>{tex}</Tex></div>
      {onTermClick && <span className="mui-formula-tip">Tap to ask “why?”</span>}
    </div>
  )
}

function Plot({
  fn, fn2, domain = [-5, 5], xLabel = 'x', yLabel = 'y', markerX, shade, height = 200,
}: {
  fn: (x: number) => number; fn2?: (x: number) => number; domain?: [number, number]; xLabel?: string; yLabel?: string; markerX?: number; shade?: [number, number]; height?: number
}) {
  const [hoverX, setHoverX] = useState<number | null>(null)
  const [lockedX, setLockedX] = useState<number | null>(null)
  const [x0, x1] = domain
  const w = 360
  const h = height
  const pad = 32
  const pts: [number, number][] = []
  let yMin = Infinity
  let yMax = -Infinity
  const n = 100
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n
    let y = NaN
    try { y = fn(x) } catch { y = NaN }
    if (Number.isFinite(y)) {
      const clamped = Math.max(-1e4, Math.min(1e4, y))
      pts.push([x, clamped])
      if (clamped < yMin) yMin = clamped
      if (clamped > yMax) yMax = clamped
    }
  }
  if (!pts.length || !Number.isFinite(yMin)) { yMin = -1; yMax = 1 }
  if (Math.abs(yMax - yMin) < 1e-6) { yMin -= 1; yMax += 1 }
  const sx = (x: number) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - pad * 2)
  const sy = (y: number) => h - pad - ((y - yMin) / (yMax - yMin || 1)) * (h - pad * 2)
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ')
  const pts2: [number, number][] = []
  if (fn2) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n
      let y = NaN
      try { y = fn2(x) } catch { y = NaN }
      if (Number.isFinite(y)) pts2.push([x, Math.max(-1e4, Math.min(1e4, y))])
    }
  }
  const d2 = pts2.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ')

  // Optional shaded definite integral region + Simpson's rule numerical value
  let shadePath = ''
  let integralVal: number | null = null
  if (shade && Number.isFinite(shade[0]) && Number.isFinite(shade[1]) && shade[1] > shade[0]) {
    const [sa, sb] = [Math.max(x0, shade[0]), Math.min(x1, shade[1])]
    if (sb > sa) {
      const steps = 40
      const hStep = (sb - sa) / steps
      const sPts: [number, number][] = []
      let simpson = 0
      for (let i = 0; i <= steps; i++) {
        const x = sa + i * hStep
        let y = 0
        try { const v = fn(x); y = Number.isFinite(v) ? v : 0 } catch { y = 0 }
        sPts.push([x, Math.max(yMin, Math.min(yMax, y))])
        const coeff = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2
        simpson += coeff * y
      }
      integralVal = (simpson * hStep) / 3
      const baseY = sy(Math.max(yMin, Math.min(yMax, 0)))
      shadePath = `M${sx(sa).toFixed(1)},${baseY.toFixed(1)} ` +
        sPts.map(([x, y]) => `L${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ') +
        ` L${sx(sb).toFixed(1)},${baseY.toFixed(1)} Z`
    }
  }
  const mY = markerX !== undefined ? (() => { try { return fn(markerX) } catch { return NaN } })() : NaN

  const activeX = hoverX ?? lockedX
  const isPinned = lockedX !== null && hoverX === null
  const aY = activeX !== null ? (() => { try { return fn(activeX) } catch { return NaN } })() : NaN
  const aY2 = activeX !== null && fn2 ? (() => { try { return fn2(activeX) } catch { return NaN } })() : NaN
  const eps = (x1 - x0) * 1e-4 || 1e-4
  const slope = activeX !== null && Number.isFinite(aY)
    ? (() => { try { return (fn(activeX + eps) - fn(activeX - eps)) / (2 * eps) } catch { return NaN } })()
    : NaN

  const xFromEvent = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width) return null
    const relX = ((e.clientX - rect.left) / rect.width) * w
    const frac = Math.max(0, Math.min(1, (relX - pad) / (w - pad * 2)))
    return x0 + frac * (x1 - x0)
  }

  // Short tangent segment around activeX
  let tanLine: { xA: number; yA: number; xB: number; yB: number } | null = null
  if (activeX !== null && Number.isFinite(aY) && Number.isFinite(slope)) {
    const dx = (x1 - x0) * 0.12
    tanLine = {
      xA: sx(activeX - dx),
      yA: sy(aY - slope * dx),
      xB: sx(activeX + dx),
      yB: sy(aY + slope * dx),
    }
  }

  return (
    <svg
      className="mui-plot"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`${yLabel} vs ${xLabel}`}
      onMouseMove={(e) => { const x = xFromEvent(e); if (x !== null) setHoverX(x) }}
      onMouseLeave={() => setHoverX(null)}
      onClick={(e) => { const x = xFromEvent(e); if (x !== null) setLockedX((prev) => (prev !== null && Math.abs(prev - x) < (x1 - x0) * 0.03 ? null : x)) }}
    >
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--line-strong)" />
      <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="var(--line-strong)" />
      {yMin < 0 && yMax > 0 && <line x1={pad} y1={sy(0)} x2={w - pad} y2={sy(0)} stroke="var(--line)" strokeDasharray="3 3" />}
      {x0 < 0 && x1 > 0 && <line x1={sx(0)} y1={pad} x2={sx(0)} y2={h - pad} stroke="var(--line)" strokeDasharray="3 3" />}
      {shadePath && <path d={shadePath} fill="var(--ed-accent)" fillOpacity="0.16" stroke="none" />}
      <path d={d} fill="none" stroke="var(--ed-accent)" strokeWidth="2.2" strokeLinejoin="round" />
      {d2 && <path d={d2} fill="none" stroke="var(--ed-danger)" strokeWidth="1.8" strokeDasharray="5 3" strokeLinejoin="round" />}
      {integralVal !== null && activeX === null && (
        <text x={w - pad} y={16} textAnchor="end" fontSize="10.5" fontFamily="var(--mono)" fill="var(--ed-accent)">
          ∫ = {integralVal.toFixed(3)}
        </text>
      )}
      {markerX !== undefined && Number.isFinite(mY) && (
        <circle cx={sx(markerX)} cy={sy(mY)} r="5" fill="var(--ed-accent)" stroke="var(--paper)" strokeWidth="2" />
      )}
      {activeX !== null && Number.isFinite(aY) && (
        <>
          <line x1={sx(activeX)} y1={pad} x2={sx(activeX)} y2={h - pad} stroke="var(--line-strong)" strokeDasharray="2 2" />
          {tanLine && <line x1={tanLine.xA} y1={tanLine.yA} x2={tanLine.xB} y2={tanLine.yB} stroke="var(--ed-danger)" strokeWidth="1.5" strokeDasharray="4 2" />}
          {Number.isFinite(aY2) && <circle cx={sx(activeX)} cy={sy(aY2)} r="3.5" fill="var(--ed-danger)" />}
          <circle cx={sx(activeX)} cy={sy(aY)} r="4" fill="var(--ink)" />
          <text x={w - pad} y={16} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill="var(--ink)">
            {isPinned ? '◆ ' : ''}({activeX.toFixed(2)}, {aY.toFixed(2)})
            {Number.isFinite(aY2) ? ` · Δ ${(aY - aY2).toFixed(2)}` : ''}
            {Number.isFinite(slope) ? ` · dy/dx ${slope.toFixed(2)}` : ''}
          </text>
        </>
      )}
      <text x={pad} y={h - 10} fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">{x0}</text>
      <text x={w - pad} y={h - 10} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">{x1} {xLabel}</text>
      <text x={pad} y={16} fontSize="10" fontFamily="var(--mono)" fill="var(--muted)">{yLabel} [{yMin.toFixed(1)}, {yMax.toFixed(1)}]</text>
    </svg>
  )
}

function Canvas2D({
  width = 360, height = 220, draw,
}: {
  width?: number; height?: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    const tw = Math.round(width * dpr)
    const th = Math.round(height * dpr)
    if (c.width !== tw || c.height !== th) {
      c.width = tw
      c.height = th
    }
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    try { draw(ctx, width, height) } catch { /* ignore transient draw error */ }
  })
  return <canvas ref={ref} className="mui-canvas" style={{ width: '100%', maxWidth: width, height: 'auto', aspectRatio: `${width}/${height}` }} />
}

function Metric({ label, value, unit = '', status = 'ok' }: { label: string; value: string | number; unit?: string; status?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className={`mui-metric mui-metric-${status}`}>
      <span className="mui-metric-label">{label}</span>
      <strong className="mui-metric-val">{value}{unit ? ` ${unit}` : ''}</strong>
    </div>
  )
}

function Callout({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children?: React.ReactNode }) {
  return <div className={`mui-callout mui-callout-${tone}`}>{children}</div>
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mui-toggle">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

function StepDeck({
  steps, active = 0, onStep,
}: {
  steps: { title: string; tex?: string; note?: string }[]; active?: number; onStep?: (i: number) => void
}) {
  const cue = useContext(StageCueContext)
  const [local, setLocal] = useState(active)
  const cueStep = cue?.kind === 'step' ? parseInt(cue.arg, 10) : NaN
  const syncedIdx = Number.isFinite(cueStep) && cueStep >= 0 && cueStep < steps.length ? cueStep : (onStep ? active : local)
  const setIdx = (n: number) => (onStep ? onStep(n) : setLocal(n))
  const cur = steps[Math.max(0, Math.min(steps.length - 1, syncedIdx))]
  if (!cur) return null
  return (
    <div className="mui-stepdeck">
      <div className="mui-step-tabs">
        {steps.map((s, i) => (
          <button key={i} type="button" className={i === syncedIdx ? 'is-on' : ''} onClick={() => setIdx(i)}>
            {i + 1}. {s.title}
          </button>
        ))}
      </div>
      <div className="mui-step-body">
        {cur.tex && <Tex display>{cur.tex}</Tex>}
        {cur.note && <p>{cur.note}</p>}
      </div>
    </div>
  )
}

function Compare({ left, right }: { left: { title: string; body: string }; right: { title: string; body: string } }) {
  return (
    <div className="mui-compare">
      <div className="mui-compare-col"><strong>{left.title}</strong><p>{left.body}</p></div>
      <div className="mui-compare-col"><strong>{right.title}</strong><p>{right.body}</p></div>
    </div>
  )
}

function ActionButton({ onClick, children }: { onClick?: () => void; children?: React.ReactNode }) {
  return <button type="button" className="mui-btn" onClick={onClick}>{children}</button>
}

function Vector2D({
  vectors, showResultant = true, height = 210,
}: {
  vectors: { label: string; x: number; y: number; color?: string }[]; showResultant?: boolean; height?: number
}) {
  const [hovered, setHovered] = useState<{ label: string; x: number; y: number; color: string } | null>(null)
  const w = 340
  const h = height
  const cx = w / 2
  const cy = h / 2
  const rx = vectors.reduce((a, v) => a + (Number.isFinite(v.x) ? v.x : 0), 0)
  const ry = vectors.reduce((a, v) => a + (Number.isFinite(v.y) ? v.y : 0), 0)
  const all = showResultant && vectors.length > 1 ? [...vectors, { label: 'R', x: rx, y: ry }] : vectors
  const maxMag = Math.max(1, ...all.map((v) => Math.hypot(v.x || 0, v.y || 0)))
  const scale = (Math.min(w, h) * 0.37) / maxMag
  const rMag = Math.hypot(rx, ry)
  const rDeg = (Math.atan2(ry, rx) * 180) / Math.PI

  const drawArrow = (x: number, y: number, color: string, label: string, dashed = false, key: string) => {
    const x2 = cx + x * scale
    const y2 = cy - y * scale
    const ang = Math.atan2(y2 - cy, x2 - cx)
    const hl = 8
    const ax1 = x2 - hl * Math.cos(ang - 0.42)
    const ay1 = y2 - hl * Math.sin(ang - 0.42)
    const ax2 = x2 - hl * Math.cos(ang + 0.42)
    const ay2 = y2 - hl * Math.sin(ang + 0.42)
    return (
      <g
        key={key}
        style={{ cursor: 'pointer' }}
        onMouseEnter={() => setHovered({ label, x, y, color })}
        onMouseLeave={() => setHovered(null)}
      >
        <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} />
        <line x1={cx} y1={cy} x2={x2} y2={y2} stroke={color} strokeWidth={dashed ? 2.4 : 2} strokeDasharray={dashed ? '5 3' : undefined} />
        <polygon points={`${x2},${y2} ${ax1},${ay1} ${ax2},${ay2}`} fill={color} />
        <text x={x2 + Math.cos(ang) * 10} y={y2 + Math.sin(ang) * 10} fontSize="11" fontFamily="var(--mono)" fill={color} textAnchor="middle">
          {label}
        </text>
      </g>
    )
  }

  const hMag = hovered ? Math.hypot(hovered.x, hovered.y) : rMag
  const hDeg = hovered ? (Math.atan2(hovered.y, hovered.x) * 180) / Math.PI : rDeg

  return (
    <svg className="mui-plot" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="2D vector diagram">
      <line x1={20} y1={cy} x2={w - 20} y2={cy} stroke="var(--line-strong)" />
      <line x1={cx} y1={16} x2={cx} y2={h - 16} stroke="var(--line-strong)" />
      {hovered && (
        <g opacity="0.65">
          <line x1={cx + hovered.x * scale} y1={cy} x2={cx + hovered.x * scale} y2={cy - hovered.y * scale} stroke={hovered.color} strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1={cx} y1={cy - hovered.y * scale} x2={cx + hovered.x * scale} y2={cy - hovered.y * scale} stroke={hovered.color} strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1={cx} y1={cy} x2={cx + hovered.x * scale} y2={cy} stroke={hovered.color} strokeWidth="2.4" />
          <line x1={cx} y1={cy} x2={cx} y2={cy - hovered.y * scale} stroke={hovered.color} strokeWidth="2.4" />
        </g>
      )}
      {vectors.map((v, i) => drawArrow(v.x || 0, v.y || 0, v.color || 'var(--ed-accent)', v.label, false, `v-${i}`))}
      {showResultant && vectors.length > 1 && drawArrow(rx, ry, 'var(--ed-danger)', `R (${rMag.toFixed(1)})`, true, 'res')}
      <text x={w - 14} y={16} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill={hovered ? 'var(--ink)' : 'var(--muted)'}>
        {hovered
          ? `${hovered.label} = (${hovered.x.toFixed(2)}, ${hovered.y.toFixed(2)}) · |v|=${hMag.toFixed(2)} · ${hDeg.toFixed(1)}°`
          : `|R| = ${rMag.toFixed(2)} · θ = ${rDeg.toFixed(1)}°`}
      </text>
    </svg>
  )
}


// ---------------- Pre-Compile LLM JSX Sanitizer & Compiler ----------------

export const PRIMITIVE_NAMES = [
  'Stage', 'Split', 'Slider', 'Formula', 'Plot', 'Canvas2D',
  'Metric', 'Callout', 'Toggle', 'StepDeck', 'Compare', 'ActionButton', 'Vector2D',
  'SketchPredictGate', 'FramePhaseSync', 'VariantMatrix', 'MolMechanismBench', 'DualInvariantCanvas',
] as const

const FORBIDDEN = /\b(window|document|globalThis|fetch|XMLHttpRequest|localStorage|sessionStorage|eval|Function|import\s*\()\b/

/** Clean common LLM JSX slips (markdown fences, imports, export default wrappers, class=, smart quotes). */
export function sanitizeStageJSX(raw: string): string {
  let s = raw.trim()
  s = s.replace(/^```(?:ui|jsx|tsx|javascript|js)?\s*/i, '').replace(/```\s*$/, '').trim()
  // Strip top-level ES import lines
  s = s.replace(/^\s*import\s+[^;\n]+;?\s*$/gm, '').trim()
  // Unwrap `export default function Foo() { ... }` or `function Foo() { ... }`
  const fnWrap = s.match(/^(?:export\s+default\s+)?function\s+\w*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?$/)
  if (fnWrap) s = fnWrap[1].trim()
  // Normalize smart quotes inside attributes & fix HTML `class=` -> `className=`
  s = s.replace(/[“”]/g, '"').replace(/’/g, "'").replace(/\bclass=/g, 'className=')
  return s.trim()
}

type CompiledComp = React.FC<{ ask: (s: string) => void; reportState: (s: Record<string, unknown>) => void; cue: StageCue | null }>
const _COMPILE_CACHE = new Map<string, { Comp: CompiledComp | null; error: string | null }>()

export function compileStageJSX(code: string): { Comp: CompiledComp | null; error: string | null } {
  const trimmed = sanitizeStageJSX(code)
  if (!trimmed) return { Comp: null, error: 'Empty UI block' }
  const hit = _COMPILE_CACHE.get(trimmed)
  if (hit) return hit
  if (FORBIDDEN.test(trimmed)) {
    return { Comp: null, error: 'Blocked unsafe browser API inside UI block' }
  }
  const hasReturn = /\breturn\s*\(?[\s\n]*</.test(trimmed)
  const body = hasReturn ? trimmed : `return (\n${trimmed}\n);`
  const wrapped = `function __StageView(props) {\nconst { ask, reportState, cue } = props;\n${body}\n}`
  try {
    const out = transform(wrapped, { transforms: ['jsx'], production: true })
    const factory = new Function(
      'React', 'useState', 'useMemo', 'useEffect', 'useCallback', 'useRef', 'useStageParam',
      ...PRIMITIVE_NAMES,
      `"use strict";\n${out.code}\nreturn __StageView;`,
    )
    const Comp = factory(
      React, useState, useMemo, useEffect, useCallback, useRef, useStageParam,
      Stage, Split, Slider, Formula, Plot, Canvas2D,
      Metric, Callout, Toggle, StepDeck, Compare, ActionButton, Vector2D,
    )
    const outVal = { Comp, error: null }
    if (_COMPILE_CACHE.size >= 64) {
      const first = _COMPILE_CACHE.keys().next().value
      if (first !== undefined) _COMPILE_CACHE.delete(first)
    }
    _COMPILE_CACHE.set(trimmed, outVal)
    return outVal
  } catch (e) {
    return { Comp: null, error: e instanceof Error ? e.message : String(e) }
  }
}

class StageBoundary extends Component<{ children: React.ReactNode; resetKey: string }, { err: string | null }> {
  state = { err: null as string | null }
  static getDerivedStateFromError(e: Error) { return { err: e.message } }
  render() {
    if (this.state.err) {
      return <div className="mui-callout mui-callout-warn">Interactive stage hit a render glitch: {this.state.err}</div>
    }
    return this.props.children
  }
}

export function StageUI({ code, live, cue = null, onAsk, onStateChange }: StageUIProps) {
  const [repaired, setRepaired] = useState<{ src: string; fixed: string } | null>(null)
  const [repairing, setRepairing] = useState(false)
  const attemptedRef = useRef<string>('')

  const effectiveCode = repaired && repaired.src === code ? repaired.fixed : code
  const compiled = useMemo(() => compileStageJSX(effectiveCode), [effectiveCode])
  const ask = useMemo(() => (p: string) => onAsk?.(p), [onAsk])
  const reportState = useMemo(() => (s: Record<string, unknown>) => onStateChange?.(s), [onStateChange])

  // Silent 1-shot self-healing repair if an LLM-generated block fails to compile after streaming
  useEffect(() => {
    if (live || !compiled.error || compiled.error.startsWith('Blocked unsafe') || attemptedRef.current === code) return
    attemptedRef.current = code
    let dead = false
    Promise.resolve().then(() => { if (!dead) setRepairing(true) })
    fetch('/api/stage/repair', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, error: compiled.error }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!dead && d?.code && d.code !== code) setRepaired({ src: code, fixed: d.code })
      })
      .catch(() => {})
      .finally(() => { if (!dead) setRepairing(false) })
    return () => { dead = true }
  }, [code, live, compiled.error])

  if (compiled.error || !compiled.Comp) {
    if (live || repairing) {
      return <div className="mui-streaming">{repairing ? 'Auto-repairing interactive stage…' : 'Building interactive stage…'}</div>
    }
    return <div className="mui-callout mui-callout-warn">Could not compile stage UI: {compiled.error}</div>
  }
  const Comp = compiled.Comp
  return (
    <StageCueContext.Provider value={cue}>
      <StageBoundary key={effectiveCode} resetKey={effectiveCode}>
        <Comp ask={ask} reportState={reportState} cue={cue} />
      </StageBoundary>
    </StageCueContext.Provider>
  )
}
