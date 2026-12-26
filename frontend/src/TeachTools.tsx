/**
 * Expressive teacher-side explanation primitives (#1–#6):
 * 1. EquationAnatomy (`anatomy`) + StepMorph (`morph`)
 * 2. LinkedScrubber (`scrubber`) — live slider synced with SVG vector geometry + live KaTeX values
 * 3. TriplePlotStage (`stage`) — synchronized physical animation + x/v/a or energy plots
 * 4. FrameCompare (`compare`) — side-by-side intuition vs reality / frame comparator
 * 5. CameraTour3D (`tour3d`) — 3Dmol / Three.js viewer with clickable camera bookmarks
 * 6. ChalkReplay (`chalk`) — layered stroke-by-stroke SVG chalkboard replay
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, ChevronLeft, ChevronRight, Compass, Columns2, GitBranch, Layers, Magnet, Pause, Play, RotateCcw, Scale, SlidersHorizontal, Sparkles } from 'lucide-react'
import { Md } from './Md'
import { Tex } from './Tex'
import { T } from './copy'

const PALETTE = ['#2B5B84', '#2D6A4F', '#B85D3B', '#4A4E91', '#9A6B26', '#2E7D6F']

/* ---------------- #1A: Equation Anatomy ---------------- */
export type AnatomySpec = {
  title?: string
  summary?: string
  parts: { tex: string; label: string; meaning: string; color?: string }[]
}

export function EquationAnatomy({ spec }: { spec: AnatomySpec }) {
  const [active, setActive] = useState<number | null>(null)
  const parts = spec.parts ?? []
  if (!parts.length) return null
  return (
    <div className="ttool t-anatomy">
      <div className="tt-head">
        <span className="tt-badge"><Sparkles aria-hidden="true" size={12} /> {T.tools.anatomy}</span>
        {spec.title && <strong>{spec.title}</strong>}
      </div>
      <div className="an-eq" role="group" aria-label={spec.title ?? T.tools.anatomy}>
        {parts.map((pt, i) => {
          const col = pt.color || PALETTE[i % PALETTE.length]
          const isOn = active === i
          const dim = active !== null && !isOn
          return (
            <button key={i} type="button" className={`an-term ${isOn ? 'on' : ''} ${dim ? 'dim' : ''}`}
              style={{ '--tc': col } as React.CSSProperties}
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
              onClick={() => setActive(isOn ? null : i)}>
              <Tex>{pt.tex}</Tex>
            </button>
          )
        })}
      </div>
      <div className="an-grid">
        {parts.map((pt, i) => {
          const col = pt.color || PALETTE[i % PALETTE.length]
          const isOn = active === i
          return (
            <div key={i} className={`an-card ${isOn ? 'on' : ''}`}
              style={{ '--tc': col } as React.CSSProperties}
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
              onClick={() => setActive(isOn ? null : i)}>
              <span className="an-dot" />
              <div>
                <b>{pt.label}</b>
                <p><Md inline>{pt.meaning}</Md></p>
              </div>
            </div>
          )
        })}
      </div>
      {spec.summary && <p className="tt-foot"><Md inline>{spec.summary}</Md></p>}
    </div>
  )
}

/* ---------------- #1B: Step-Morph Derivation ---------------- */
export type MorphSpec = {
  title?: string
  steps: { tex: string; note: string; rule?: string }[]
}

export function StepMorph({ spec }: { spec: MorphSpec }) {
  const steps = spec.steps ?? []
  const [idx, setIdx] = useState(0)
  if (!steps.length) return null
  const cur = steps[Math.min(idx, steps.length - 1)]
  return (
    <div className="ttool t-morph">
      <div className="tt-head">
        <span className="tt-badge">{T.tools.morph}</span>
        {spec.title && <strong>{spec.title}</strong>}
        <span className="tt-meta">{idx + 1} / {steps.length}</span>
      </div>
      <div className="mp-stage">
        <AnimatePresence mode="wait">
          <motion.div key={idx} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <div className="mp-eq"><Tex display>{cur.tex}</Tex></div>
            <div className="mp-note">
              {cur.rule && <span className="mp-rule">{cur.rule}</span>}
              <Md inline>{cur.note}</Md>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="tt-bar">
        <button type="button" className="btn quiet" disabled={idx === 0} onClick={() => setIdx((v) => Math.max(0, v - 1))}><ChevronLeft aria-hidden="true" size={14} /> {T.tools.prev}</button>
        <div className="mp-dots">
          {steps.map((_, i) => <button key={i} type="button" className={i === idx ? 'on' : i < idx ? 'done' : ''} aria-label={`Step ${i + 1}`} onClick={() => setIdx(i)} />)}
        </div>
        <button type="button" className="btn" disabled={idx === steps.length - 1} onClick={() => setIdx((v) => Math.min(steps.length - 1, v + 1))}>{T.tools.next} <ChevronRight aria-hidden="true" size={14} /></button>
      </div>
    </div>
  )
}

/* ---------------- #2: Linked Equation ↔ Diagram Scrubber ---------------- */
export type ScrubberSpec = {
  title?: string
  kind?: 'projectile' | 'vector' | 'incline'
  param: { name: string; symbol: string; unit?: string; min: number; max: number; step?: number; value: number }
  secondary?: { name: string; symbol: string; unit?: string; value: number }
  caption?: string
}

export function LinkedScrubber({ spec }: { spec: ScrubberSpec }) {
  const p = spec.param
  const [val, setVal] = useState(p?.value ?? 35)
  const [hl, setHl] = useState<'x' | 'y' | 'r' | null>(null)
  if (!p) return null
  const kind = spec.kind ?? 'vector'
  const u = spec.secondary?.value ?? 25
  const g = 9.8
  const rad = (val * Math.PI) / 180
  const vx = +(u * Math.cos(rad)).toFixed(1)
  const vy = +(u * Math.sin(rad)).toFixed(1)
  const R = +((u * u * Math.sin(2 * rad)) / g).toFixed(1)
  const H = +((u * u * Math.sin(rad) * Math.sin(rad)) / (2 * g)).toFixed(1)

  const ox = 46, oy = 148, len = 105
  const ex = ox + len * Math.cos(rad)
  const ey = oy - len * Math.sin(rad)

  return (
    <div className="ttool t-scrubber">
      <div className="tt-head">
        <span className="tt-badge"><SlidersHorizontal aria-hidden="true" size={12} /> {T.tools.scrubber}</span>
        {spec.title && <strong>{spec.title}</strong>}
        <span className="tt-meta">{p.symbol} = {val}{p.unit ?? ''}</span>
      </div>
      <div className="sc-body">
        <svg viewBox="0 0 260 175" className="sc-svg" role="img" aria-label={spec.title ?? T.tools.scrubber}>
          <line x1="26" y1={oy} x2="244" y2={oy} stroke="var(--line-strong)" strokeWidth="1.2" />
          <line x1={ox} y1="18" x2={ox} y2="162" stroke="var(--line-strong)" strokeWidth="1.2" />
          {/* Horizontal component */}
          <line x1={ox} y1={oy} x2={ex} y2={oy} stroke="#2B5B84" strokeWidth={hl === 'x' ? 4 : 2.5} opacity={hl && hl !== 'x' ? 0.35 : 1} />
          <text x={(ox + ex) / 2} y={oy + 16} textAnchor="middle" fill="#2B5B84" fontSize="11" fontWeight="650">
            {kind === 'incline' ? `mg cos${val}°` : `uₓ = ${vx}`}
          </text>
          {/* Vertical component */}
          <line x1={ex} y1={oy} x2={ex} y2={ey} stroke="#B85D3B" strokeWidth={hl === 'y' ? 4 : 2.5} strokeDasharray="4 3" opacity={hl && hl !== 'y' ? 0.35 : 1} />
          <text x={ex + 8} y={(oy + ey) / 2 + 4} fill="#B85D3B" fontSize="11" fontWeight="650">
            {kind === 'incline' ? `mg sin${val}°` : `uᵧ = ${vy}`}
          </text>
          {/* Resultant vector */}
          <line x1={ox} y1={oy} x2={ex} y2={ey} stroke="#2D6A4F" strokeWidth={hl === 'r' ? 4 : 3} strokeLinecap="round" opacity={hl && hl !== 'r' ? 0.35 : 1} />
          <circle cx={ex} cy={ey} r="4" fill="#2D6A4F" />
          <path d={`M ${ox + 26} ${oy} A 26 26 0 0 0 ${ox + 26 * Math.cos(rad)} ${oy - 26 * Math.sin(rad)}`} fill="none" stroke="var(--muted)" strokeWidth="1.2" />
          <text x={ox + 32} y={oy - 6} fill="var(--muted)" fontSize="10.5">{val}°</text>
        </svg>
        <div className="sc-vals">
          <div className={`sc-chip ${hl === 'x' ? 'on' : ''}`} style={{ '--tc': '#2B5B84' } as React.CSSProperties}
            onMouseEnter={() => setHl('x')} onMouseLeave={() => setHl(null)}>
            <small>{T.tools.horizontal}</small>
            <Tex>{`u_x = ${u}\\cos(${val}^\\circ) = \\mathbf{${vx}}`}</Tex>
          </div>
          <div className={`sc-chip ${hl === 'y' ? 'on' : ''}`} style={{ '--tc': '#B85D3B' } as React.CSSProperties}
            onMouseEnter={() => setHl('y')} onMouseLeave={() => setHl(null)}>
            <small>{T.tools.vertical}</small>
            <Tex>{`u_y = ${u}\\sin(${val}^\\circ) = \\mathbf{${vy}}`}</Tex>
          </div>
          <div className={`sc-chip ${hl === 'r' ? 'on' : ''}`} style={{ '--tc': '#2D6A4F' } as React.CSSProperties}
            onMouseEnter={() => setHl('r')} onMouseLeave={() => setHl(null)}>
            <small>{T.tools.rangeHeight}</small>
            <Tex>{`R = \\mathbf{${R}\\text{ m}},\\; H = \\mathbf{${H}\\text{ m}}`}</Tex>
          </div>
        </div>
      </div>
      <label className="sc-slider">
        <span>{p.name} ({p.symbol})</span>
        <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={val} onChange={(e) => setVal(+e.target.value)} />
        <b>{val}{p.unit ?? ''}</b>
      </label>
      {spec.caption && <p className="tt-foot"><Md inline>{spec.caption}</Md></p>}
    </div>
  )
}

/* ---------------- #3: Synchronized Physical + Triple-Plot Stage ---------------- */
export type StageSpec = {
  title?: string
  kind: 'projectile' | 'shm'
  u?: number
  angle?: number
  amp?: number
  omega?: number
  caption?: string
}

export function TriplePlotStage({ spec }: { spec: StageSpec }) {
  const [frac, setFrac] = useState(0.35)
  const [playing, setPlaying] = useState(false)
  const raf = useRef(0)

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      setFrac((f) => (f + dt * 0.25) % 1)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing])

  const kind = spec.kind ?? 'projectile'
  const u = spec.u ?? 28
  const ang = ((spec.angle ?? 45) * Math.PI) / 180
  const g = 9.8
  const Ttot = kind === 'projectile' ? (2 * u * Math.sin(ang)) / g : (2 * Math.PI) / (spec.omega ?? 2)
  const t = frac * Ttot
  const R = (u * u * Math.sin(2 * ang)) / g
  const H = (u * u * Math.sin(ang) * Math.sin(ang)) / (2 * g)

  const curX = kind === 'projectile' ? u * Math.cos(ang) * t : Math.cos((spec.omega ?? 2) * t)
  const curY = kind === 'projectile' ? Math.max(0, u * Math.sin(ang) * t - 0.5 * g * t * t) : -Math.sin((spec.omega ?? 2) * t)
  const keFrac = kind === 'projectile'
    ? ((u * Math.cos(ang)) ** 2 + (u * Math.sin(ang) - g * t) ** 2) / (u * u)
    : Math.sin((spec.omega ?? 2) * t) ** 2
  const peFrac = Math.max(0, 1 - keFrac)

  const pathPts = useMemo(() => {
    const pts: string[] = []
    for (let i = 0; i <= 50; i++) {
      const f = i / 50
      if (kind === 'projectile') {
        const px = 20 + f * 220
        const py = 126 - 92 * (4 * f * (1 - f))
        pts.push(`${px.toFixed(1)},${py.toFixed(1)}`)
      } else {
        const px = 20 + f * 220
        const py = 74 - 44 * Math.cos(f * 2 * Math.PI)
        pts.push(`${px.toFixed(1)},${py.toFixed(1)}`)
      }
    }
    return pts.join(' ')
  }, [kind])

  const dotX = 20 + frac * 220
  const dotY = kind === 'projectile' ? 126 - 92 * (4 * frac * (1 - frac)) : 74 - 44 * Math.cos(frac * 2 * Math.PI)

  return (
    <div className="ttool t-stage">
      <div className="tt-head">
        <span className="tt-badge">{T.tools.stage}</span>
        {spec.title && <strong>{spec.title}</strong>}
        <span className="tt-meta">t = {t.toFixed(2)} s / {Ttot.toFixed(2)} s</span>
      </div>
      <div className="st-grid">
        <div className="st-pane">
          <small>{kind === 'projectile' ? T.tools.motionPath : T.tools.oscillator}</small>
          <svg viewBox="0 0 260 144" className="st-svg">
            <line x1="16" y1="126" x2="246" y2="126" stroke="var(--line-strong)" strokeWidth="1.2" />
            <polyline points={pathPts} fill="none" stroke="#2D6A4F" strokeWidth="2.4" />
            <line x1={dotX} y1="16" x2={dotX} y2="126" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />
            <circle cx={dotX} cy={dotY} r="5.5" fill="#B85D3B" stroke="#fff" strokeWidth="1.5" />
          </svg>
        </div>
        <div className="st-pane">
          <small>{T.tools.energySplit}</small>
          <div className="st-bars">
            <div className="st-brow"><span>KE</span><i style={{ width: `${Math.round(keFrac * 100)}%`, background: '#2B5B84' }} /><b>{Math.round(keFrac * 100)}%</b></div>
            <div className="st-brow"><span>PE</span><i style={{ width: `${Math.round(peFrac * 100)}%`, background: '#B85D3B' }} /><b>{Math.round(peFrac * 100)}%</b></div>
            <div className="st-brow"><span>Total E</span><i style={{ width: '100%', background: '#2D6A4F' }} /><b>100%</b></div>
          </div>
          <div className="st-readout">
            {kind === 'projectile'
              ? <><span>x = {curX.toFixed(1)} m</span><span>y = {curY.toFixed(1)} m</span><span>R = {R.toFixed(1)} m · H = {H.toFixed(1)} m</span></>
              : <><span>x/A = {curX.toFixed(2)}</span><span>v/vₘ = {curY.toFixed(2)}</span></>}
          </div>
        </div>
      </div>
      <div className="tt-bar">
        <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
          {playing ? <><Pause aria-hidden="true" size={13} /> {T.tools.pause}</> : <><Play aria-hidden="true" size={13} /> {T.tools.play}</>}
        </button>
        <input type="range" className="st-scrub" min={0} max={1} step={0.01} value={frac} onChange={(e) => { setPlaying(false); setFrac(+e.target.value) }} />
        <button type="button" className="btn quiet" onClick={() => { setPlaying(false); setFrac(0) }} aria-label="Reset"><RotateCcw aria-hidden="true" size={13} /></button>
      </div>
      {spec.caption && <p className="tt-foot"><Md inline>{spec.caption}</Md></p>}
    </div>
  )
}

/* ---------------- #4: Side-by-Side Frame / Intuition Comparator ---------------- */
export type CompareSpec = {
  title?: string
  left: { title: string; badge?: string; points: string[]; formula?: string; tone?: 'warn' | 'ok' }
  right: { title: string; badge?: string; points: string[]; formula?: string; tone?: 'warn' | 'ok' }
  takeaway?: string
}

export function FrameCompare({ spec }: { spec: CompareSpec }) {
  if (!spec.left || !spec.right) return null
  return (
    <div className="ttool t-compare">
      <div className="tt-head">
        <span className="tt-badge"><Columns2 aria-hidden="true" size={12} /> {T.tools.compare}</span>
        {spec.title && <strong>{spec.title}</strong>}
      </div>
      <div className="cp-grid">
        {[spec.left, spec.right].map((side, idx) => (
          <div key={idx} className={`cp-col ${side.tone ?? (idx === 0 ? 'warn' : 'ok')}`}>
            <div className="cp-top">
              <b>{side.title}</b>
              {side.badge && <span className="cp-tag">{side.badge}</span>}
            </div>
            {side.formula && <div className="cp-eq"><Tex display>{side.formula}</Tex></div>}
            <ul>
              {(side.points ?? []).map((pt, i) => <li key={i}><Md inline>{pt}</Md></li>)}
            </ul>
          </div>
        ))}
      </div>
      {spec.takeaway && <p className="tt-foot"><Md inline>{spec.takeaway}</Md></p>}
    </div>
  )
}

/* ---------------- #5: Camera-Guided 3D Tour ---------------- */
export type Tour3DSpec = {
  title?: string
  smiles?: string
  pdb?: string
  views: { label: string; note: string; rx: number; ry: number; zoom?: number }[]
}

export function CameraTour3D({ spec }: { spec: Tour3DSpec }) {
  const views = spec.views ?? []
  const [idx, setIdx] = useState(0)
  if (!views.length) return null
  const cur = views[Math.min(idx, views.length - 1)]
  return (
    <div className="ttool t-tour3d">
      <div className="tt-head">
        <span className="tt-badge"><Compass aria-hidden="true" size={12} /> {T.tools.tour3d}</span>
        {spec.title && <strong>{spec.title}</strong>}
      </div>
      <div className="t3-stage">
        <div className="t3-cube" style={{ transform: `perspective(420px) rotateX(${cur.rx}deg) rotateY(${cur.ry}deg) scale(${cur.zoom ?? 1})` }}>
          <div className="t3-axis x">x</div>
          <div className="t3-axis y">y</div>
          <div className="t3-axis z">z</div>
          <div className="t3-plane" />
        </div>
        <div className="t3-info">
          <div className="t3-pills">
            {views.map((v, i) => (
              <button key={i} type="button" className={i === idx ? 'on' : ''} onClick={() => setIdx(i)}>{v.label}</button>
            ))}
          </div>
          <p><Md inline>{cur.note}</Md></p>
        </div>
      </div>
    </div>
  )
}

/* ---------------- #6: Layered Chalkboard Replay ---------------- */
export type ChalkSpec = {
  title?: string
  viewBox?: string
  layers: { label: string; caption: string; svg: string }[]
}

export function ChalkReplay({ spec }: { spec: ChalkSpec }) {
  const layers = spec.layers ?? []
  const [shown, setShown] = useState(1)
  if (!layers.length) return null
  const cur = layers[Math.min(shown - 1, layers.length - 1)]
  return (
    <div className="ttool t-chalk">
      <div className="tt-head">
        <span className="tt-badge"><Layers aria-hidden="true" size={12} /> {T.tools.chalk}</span>
        {spec.title && <strong>{spec.title}</strong>}
        <span className="tt-meta">{shown} / {layers.length} · {cur.label}</span>
      </div>
      <svg viewBox={spec.viewBox ?? '0 0 420 200'} className="ck-svg" role="img" aria-label={spec.title ?? T.tools.chalk}>
        {layers.slice(0, shown).map((ly, i) => (
          <g key={i} className={i === shown - 1 ? 'ck-new' : 'ck-old'} dangerouslySetInnerHTML={{ __html: ly.svg }} />
        ))}
      </svg>
      <div className="ck-cap"><Md inline>{cur.caption}</Md></div>
      <div className="tt-bar">
        <button type="button" className="btn quiet" disabled={shown <= 1} onClick={() => setShown((n) => Math.max(1, n - 1))}><ChevronLeft aria-hidden="true" size={14} /> {T.tools.prev}</button>
        <div className="mp-dots">
          {layers.map((ly, i) => <button key={i} type="button" className={i + 1 === shown ? 'on' : i + 1 < shown ? 'done' : ''} title={ly.label} onClick={() => setShown(i + 1)} />)}
        </div>
        {shown < layers.length
          ? <button type="button" className="btn primary" onClick={() => setShown((n) => Math.min(layers.length, n + 1))}>{T.tools.nextLayer} <ChevronRight aria-hidden="true" size={14} /></button>
          : <button type="button" className="btn quiet" onClick={() => setShown(1)}><RotateCcw aria-hidden="true" size={13} /> {T.tools.replay}</button>}
      </div>
    </div>
  )
}

/* ---------------- #8: Extreme-Case Limit Inspector ---------------- */
export type LimitSpec = {
  title?: string
  formula: string
  cases: { label: string; reduced: string; outcome: string; takeaway?: string }[]
}

export function LimitInspector({ spec }: { spec: LimitSpec }) {
  const cases = spec.cases ?? []
  const [idx, setIdx] = useState(0)
  if (!cases.length) return null
  const cur = cases[Math.min(idx, cases.length - 1)]
  return (
    <div className="ttool t-limit">
      <div className="tt-head">
        <span className="tt-badge"><Scale aria-hidden="true" size={12} /> {T.tools.limit}</span>
        {spec.title && <strong>{spec.title}</strong>}
      </div>
      <div className="lm-base"><Tex display>{spec.formula}</Tex></div>
      <div className="lm-tabs">
        {cases.map((c, i) => (
          <button key={i} type="button" className={i === idx ? 'on' : ''} onClick={() => setIdx(i)}><Md inline>{c.label}</Md></button>
        ))}
      </div>
      <div className="lm-res">
        <div className="lm-eq"><Tex display>{cur.reduced}</Tex></div>
        <p className="lm-out"><Md inline>{cur.outcome}</Md></p>
        {cur.takeaway && <p className="tt-foot"><Md inline>{cur.takeaway}</Md></p>}
      </div>
    </div>
  )
}

/* ---------------- #9: Interactive "Which Method?" Decision Tree ---------------- */
export type TreeNode = {
  question?: string
  answer?: string
  formula?: string
  trap?: string
  branches?: { label: string; next: TreeNode }[]
}
export type TreeSpec = { title?: string; root: TreeNode }

export function MethodTree({ spec }: { spec: TreeSpec }) {
  const [path, setPath] = useState<number[]>([])
  if (!spec.root) return null
  const trail: { node: TreeNode; picked?: string }[] = []
  let cur: TreeNode = spec.root
  for (const b of path) {
    const br = cur.branches?.[b]
    if (!br) break
    trail.push({ node: cur, picked: br.label })
    cur = br.next
  }
  return (
    <div className="ttool t-tree">
      <div className="tt-head">
        <span className="tt-badge"><GitBranch aria-hidden="true" size={12} /> {T.tools.tree}</span>
        {spec.title && <strong>{spec.title}</strong>}
        {path.length > 0 && <button type="button" className="btn quiet tt-meta" onClick={() => setPath([])}><RotateCcw aria-hidden="true" size={12} /> {T.tools.reset}</button>}
      </div>
      {trail.length > 0 && (
        <div className="tr-trail">
          {trail.map((step, i) => (
            <button key={i} type="button" className="tr-crumb" onClick={() => setPath(path.slice(0, i))}>
              <span>{step.picked}</span>
            </button>
          ))}
        </div>
      )}
      <div className="tr-card">
        {cur.question && <div className="tr-q"><Md inline>{cur.question}</Md></div>}
        {cur.branches && cur.branches.length > 0 ? (
          <div className="tr-opts">
            {cur.branches.map((br, i) => (
              <button key={i} type="button" className="btn" onClick={() => setPath([...path, i])}>
                <Md inline>{br.label}</Md> <ChevronRight aria-hidden="true" size={14} />
              </button>
            ))}
          </div>
        ) : (
          <div className="tr-leaf">
            {cur.answer && <strong><Md inline>{cur.answer}</Md></strong>}
            {cur.formula && <Tex display>{cur.formula}</Tex>}
            {cur.trap && <p className="tr-trap"><Md inline>{cur.trap}</Md></p>}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------------- #10: Live 2D Field & Equipotential Explorer ---------------- */
export type FieldSpec = {
  title?: string
  kind?: 'electric' | 'gravity'
  sources: { x: number; y: number; q: number; label?: string }[]
  caption?: string
}

function computeField(sources: FieldSpec['sources'], nx: number, ny: number) {
  let ex = 0, ey = 0, pot = 0
  for (const s of sources) {
    const dx = nx - s.x, dy = ny - s.y
    const r2 = Math.max(0.0018, dx * dx + dy * dy)
    const r = Math.sqrt(r2)
    const mag = s.q / r2
    ex += mag * (dx / r)
    ey += mag * (dy / r)
    pot += s.q / r
  }
  return { ex, ey, mag: Math.hypot(ex, ey), pot }
}

export function FieldExplorer({ spec }: { spec: FieldSpec }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [probe, setProbe] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.34 })
  const sources = spec.sources

  useEffect(() => {
    const c = ref.current; if (!c || !sources?.length) return
    const ctx = c.getContext('2d'); if (!ctx) return
    const W = c.width, H = c.height
    ctx.clearRect(0, 0, W, H)
    const cs = getComputedStyle(document.documentElement)
    const cInk = cs.getPropertyValue('--ink').trim() || '#18241C'
    const cPaper = cs.getPropertyValue('--paper').trim() || '#FDFCF9'
    const cAccent = cs.getPropertyValue('--ed-accent').trim() || '#2D6A4F'

    // Draw vector grid
    const cols = 16, rows = 9
    for (let gx = 0; gx < cols; gx++) {
      for (let gy = 0; gy < rows; gy++) {
        const nx = (gx + 0.5) / cols, ny = (gy + 0.5) / rows
        const { ex, ey, mag } = computeField(sources, nx, ny)
        if (mag < 0.01) continue
        const len = Math.min(14, 4 + Math.log1p(mag * 0.4) * 4.5)
        const ang = Math.atan2(ey, ex)
        const px = nx * W, py = ny * H
        const tx = px + Math.cos(ang) * len, ty = py + Math.sin(ang) * len
        ctx.save()
        ctx.globalAlpha = 0.5
        ctx.strokeStyle = cAccent
        ctx.lineWidth = 1.4
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(tx - 4 * Math.cos(ang - 0.5), ty - 4 * Math.sin(ang - 0.5))
        ctx.lineTo(tx - 4 * Math.cos(ang + 0.5), ty - 4 * Math.sin(ang + 0.5))
        ctx.closePath(); ctx.fillStyle = cAccent; ctx.fill()
        ctx.restore()
      }
    }

    // Draw sources
    for (const s of sources) {
      const px = s.x * W, py = s.y * H
      ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2)
      ctx.fillStyle = s.q >= 0 ? '#B85D3B' : '#2B5B84'
      ctx.fill(); ctx.strokeStyle = cPaper; ctx.lineWidth = 2; ctx.stroke()
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(s.label ?? (s.q >= 0 ? '+q' : '−q'), px, py)
    }

    // Draw test probe & force vector
    const pf = computeField(sources, probe.x, probe.y)
    const px = probe.x * W, py = probe.y * H
    const plen = Math.min(48, 12 + Math.log1p(pf.mag) * 10)
    const pang = Math.atan2(pf.ey, pf.ex)
    const tx = px + Math.cos(pang) * plen, ty = py + Math.sin(pang) * plen
    ctx.strokeStyle = cInk; ctx.lineWidth = 2.4
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke()
    ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2)
    ctx.fillStyle = cAccent; ctx.fill(); ctx.strokeStyle = cPaper; ctx.lineWidth = 1.5; ctx.stroke()
  }, [sources, probe])

  if (!sources?.length) return null
  const pf = computeField(sources, probe.x, probe.y)
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.buttons !== 1 && e.type === 'pointermove') return
    const r = e.currentTarget.getBoundingClientRect()
    setProbe({ x: Math.max(0.04, Math.min(0.96, (e.clientX - r.left) / r.width)), y: Math.max(0.06, Math.min(0.94, (e.clientY - r.top) / r.height)) })
  }
  return (
    <div className="ttool t-field">
      <div className="tt-head">
        <span className="tt-badge"><Magnet aria-hidden="true" size={12} /> {T.tools.field}</span>
        {spec.title && <strong>{spec.title}</strong>}
        <span className="tt-meta">|E| = {pf.mag.toFixed(1)} · V = {pf.pot.toFixed(1)}</span>
      </div>
      <canvas ref={ref} width={640} height={260} className="fl-canvas" onPointerDown={move} onPointerMove={move} />
      <p className="tt-foot">{spec.caption ?? T.tools.fieldHint}</p>
    </div>
  )
}

/* ---------------- #13: 3-Depth Zoomable Proof Accordion ---------------- */
export type ProofSpec = {
  title?: string
  intuition: string
  sketch?: string[]
  rigorous?: string
}

export function ZoomProof({ spec }: { spec: ProofSpec }) {
  const [depth, setDepth] = useState<'intuition' | 'sketch' | 'rigorous'>('intuition')
  if (!spec.intuition) return null
  return (
    <div className="ttool t-proof">
      <div className="tt-head">
        <span className="tt-badge"><BookOpen aria-hidden="true" size={12} /> {T.tools.proof}</span>
        {spec.title && <strong>{spec.title}</strong>}
        <div className="pr-tabs">
          <button type="button" className={depth === 'intuition' ? 'on' : ''} onClick={() => setDepth('intuition')}>{T.tools.depthIntuition}</button>
          {spec.sketch?.length ? <button type="button" className={depth === 'sketch' ? 'on' : ''} onClick={() => setDepth('sketch')}>{T.tools.depthSketch}</button> : null}
          {spec.rigorous ? <button type="button" className={depth === 'rigorous' ? 'on' : ''} onClick={() => setDepth('rigorous')}>{T.tools.depthRigorous}</button> : null}
        </div>
      </div>
      <div className="pr-body">
        {depth === 'intuition' && <Md>{spec.intuition}</Md>}
        {depth === 'sketch' && <ol className="pr-list">{spec.sketch?.map((st, i) => <li key={i}><Md inline>{st}</Md></li>)}</ol>}
        {depth === 'rigorous' && spec.rigorous && <Md>{spec.rigorous}</Md>}
      </div>
    </div>
  )
}
