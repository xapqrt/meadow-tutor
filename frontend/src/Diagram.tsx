import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { Diagram as D } from './types'
import { Md } from './Md'
import { mathjsEval } from './mathjsEval'

const W = 560
const H = 360
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' }
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' }
const plain = (s?: string) =>
  (s ?? '')
    .replace(/_\{?(\d+)\}?/g, (_, n: string) => [...n].map((c) => SUB[c] ?? c).join(''))
    .replace(/\$/g, '')
    .replace(/\\(?:mathrm|text)\{([^}]*)\}/g, '$1')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/\^\{?(-?\d+)\}?/g, (_, n: string) => [...n].map((c) => SUP[c] ?? c).join(''))

function niceStep(span: number) {
  const raw = span / 8
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const f = raw / p
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p
}

const fmt = (v: number) => (Number.isFinite(v) ? String(+v.toFixed(2)) : '–')

export function Diagram({ d }: { d: D }) {
  const [x0, x1] = d.xrange?.length === 2 ? d.xrange : [-5, 5]
  const [y0, y1] = d.yrange?.length === 2 ? d.yrange : [-4, 4]
  const [vals, setVals] = useState<Record<string, number>>(Object.fromEntries((d.sliders ?? []).map((s) => [s.name, s.value])))
  const [pts, setPts] = useState(() => (d.points ?? []).map((p) => ({ x: p.x, y: p.y })))
  const [drag, setDrag] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)

  const sc = Math.min(W / (x1 - x0), H / (y1 - y0))
  const ox = (W - (x1 - x0) * sc) / 2
  const oy = (H - (y1 - y0) * sc) / 2
  const X = (x: number) => ox + (x - x0) * sc
  const Y = (y: number) => H - oy - (y - y0) * sc
  const step = niceStep(Math.max(x1 - x0, y1 - y0))

  const [mj, setMj] = useState<Awaited<ReturnType<typeof mathjsEval>> | null>(null)
  useEffect(() => { let on = true; mathjsEval().then((m) => { if (on) setMj(m) }); return () => { on = false } }, [])

  const grid = useMemo(() => {
    const xs: number[] = []
    const ys: number[] = []
    for (let v = Math.ceil(x0 / step) * step; v <= x1; v += step) xs.push(+v.toFixed(6))
    for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ys.push(+v.toFixed(6))
    return { xs, ys }
  }, [x0, x1, y0, y1, step])

  const curves = useMemo(
    () =>
      (d.curves ?? []).map((c) => {
        if (!mj) return { path: '', label: c.label }
        try {
          const f = mj.compile(c.expr)
          const out: string[] = []
          for (let i = 0; i <= 260; i++) {
            const x = x0 + ((x1 - x0) * i) / 260
            let y: number
            try { y = Number(f.evaluate({ x, ...vals })) } catch { continue }
            if (Number.isFinite(y) && y >= y0 - 50 && y <= y1 + 50) out.push(`${out.length ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`)
          }
          return { path: out.join(' '), label: c.label }
        } catch {
          return { path: '', label: c.label }
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mj, d.curves, vals, x0, x1, y0, y1],
  )

  const firstDrag = (d.points ?? []).findIndex((p) => p.draggable)
  const live = firstDrag >= 0 ? pts[firstDrag] : null
  const readouts = (d.readouts ?? []).map((r) => {
    if (!mj) return { label: plain(r.label), value: '–' }
    try {
      const scope = { px: live?.x ?? 0, py: live?.y ?? 0, atan2: Math.atan2, ...vals }
      return { label: plain(r.label), value: fmt(Number(mj.evaluate(r.expr, scope))) }
    } catch {
      return { label: plain(r.label), value: '–' }
    }
  })

  const toMath = (e: React.PointerEvent) => {
    const el = svg.current!
    const pt = el.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(el.getScreenCTM()!.inverse())
    const snap = (v: number) => Math.round(v * 10) / 10
    return { x: snap(x0 + (p.x - ox) / sc), y: snap(y0 + (H - oy - p.y) / sc) }
  }
  const clamp = (p: { x: number; y: number }) => ({ x: Math.min(x1, Math.max(x0, p.x)), y: Math.min(y1, Math.max(y0, p.y)) })

  return (
    <figure className="diagram">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={plain(d.caption) || 'diagram'}
        onPointerMove={(e) => { if (drag !== null) setPts((p) => p.map((q, i) => (i === drag ? clamp(toMath(e)) : q))) }}
        onPointerUp={() => setDrag(null)} onPointerLeave={() => setDrag(null)}>
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--accent)" />
          </marker>
        </defs>
        {grid.xs.map((v) => <line key={'gx' + v} x1={X(v)} x2={X(v)} y1={0} y2={H} className="grid" />)}
        {grid.ys.map((v) => <line key={'gy' + v} y1={Y(v)} y2={Y(v)} x1={0} x2={W} className="grid" />)}
        {y0 <= 0 && y1 >= 0 && <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} className="axis" />}
        {x0 <= 0 && x1 >= 0 && <line y1={0} y2={H} x1={X(0)} x2={X(0)} className="axis" />}
        {grid.xs.filter((v) => v !== 0).map((v) => (
          <text key={'tx' + v} x={X(v)} y={Math.min(H - 4, Math.max(12, Y(0) + 13))} className="tick" textAnchor="middle">{v}</text>
        ))}
        {grid.ys.filter((v) => v !== 0).map((v) => (
          <text key={'ty' + v} x={Math.min(W - 24, Math.max(4, X(0) + 6))} y={Y(v) - 3} className="tick">{v}</text>
        ))}
        {(d.circles ?? []).map((c, i) => (
          <motion.ellipse key={'c' + i} cx={X(c.cx)} cy={Y(c.cy)} rx={c.r * sc} ry={c.r * sc} className="shape"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8 }} />
        ))}
        {curves.map((c, i) => <path key={'k' + i} d={c.path} className="curve" />)}
        {(d.vectors ?? []).map((v, i) => (
          <g key={'v' + i}>
            <line x1={X(v.x1)} y1={Y(v.y1)} x2={X(v.x2)} y2={Y(v.y2)} className="vec" markerEnd="url(#arr)" />
            {v.label && <text x={(X(v.x1) + X(v.x2)) / 2 + 6} y={(Y(v.y1) + Y(v.y2)) / 2 - 6} className="lab">{plain(v.label)}</text>}
          </g>
        ))}
        {live && firstDrag >= 0 && (
          <>
            <line x1={X(live.x)} y1={Y(live.y)} x2={X(live.x)} y2={Y(0)} className="proj" />
            <line x1={X(live.x)} y1={Y(live.y)} x2={X(0)} y2={Y(live.y)} className="proj" />
            <line x1={X(0)} y1={Y(0)} x2={X(live.x)} y2={Y(live.y)} className="vec" />
          </>
        )}
        {(d.points ?? []).map((p, i) => {
          const q = pts[i] ?? p
          return (
            <g key={'p' + i} className={p.draggable ? 'drag' : ''}
              onPointerDown={(e) => { if (p.draggable) { (e.target as Element).setPointerCapture?.(e.pointerId); setDrag(i) } }}>
              {p.draggable && <circle cx={X(q.x)} cy={Y(q.y)} r={16} className="halo" />}
              <circle cx={X(q.x)} cy={Y(q.y)} r={p.draggable ? 7 : 4.5} className="pt" />
              {(p.label || p.draggable) && (
                <text x={X(q.x) + 10} y={Y(q.y) - 10} className="lab">
                  {plain(p.label)}{p.draggable ? ` (${fmt(q.x)}, ${fmt(q.y)})` : ''}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {(readouts.length > 0 || (d.sliders ?? []).length > 0) && (
        <div className="controls">
          {readouts.length > 0 && (
            <div className="readouts">
              {readouts.map((r) => <span key={r.label}><i>{r.label}</i><b>{r.value}</b></span>)}
            </div>
          )}
          {(d.sliders ?? []).map((s) => (
            <label key={s.name}>
              <span>{s.name} <b>{vals[s.name]?.toFixed(2)}</b></span>
              <input type="range" min={s.min} max={s.max} step={(s.max - s.min) / 200} value={vals[s.name]}
                onChange={(e) => setVals({ ...vals, [s.name]: +e.target.value })} />
            </label>
          ))}
        </div>
      )}
      {firstDrag >= 0 && <p className="dhint">Drag the point</p>}
      {d.caption && <figcaption><Md inline>{d.caption}</Md></figcaption>}
    </figure>
  )
}
