/**
 * "Compile Your Wrong Equation" — Counterfactual Physics & Math Sandbox.
 * Compiles the student's candidate equation alongside the true law via SymPy and animates
 * YOUR UNIVERSE vs REALITY at 60fps with direct canvas click/drag scrubbing, theme-aware colors,
 * live |Δy| divergence readout, Enter-to-compile, and Spacebar pause/resume.
 */
import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { api, type CounterfactualPreset, type CounterfactualResult } from './api'

export function CounterfactualLab({ onClose }: { onClose: () => void }) {
  const [presets, setPresets] = useState<CounterfactualPreset[]>([])
  const [active, setActive] = useState<CounterfactualPreset | null>(null)
  const [userExpr, setUserExpr] = useState('')
  const [trueExpr, setTrueExpr] = useState('')
  const [variable, setVariable] = useState('t')
  const [result, setResult] = useState<CounterfactualResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [playing, setPlaying] = useState(true)
  const frameRef = useRef(0)
  const playingRef = useRef(true)
  const scrubbingRef = useRef(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => { playingRef.current = playing }, [playing])

  useEffect(() => {
    api.counterfactualPresets().then((list) => {
      setPresets(list)
      if (list[0]) selectPreset(list[0])
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runCompile = async (u: string, t: string, v: string, domain: [number, number], scene: string) => {
    setErr(null)
    try {
      const res = await api.counterfactualCompile({ user_expr: u, true_expr: t, variable: v, domain, scene })
      setResult(res)
      frameRef.current = 0
      playingRef.current = true
      setPlaying(true)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  const selectPreset = (p: CounterfactualPreset) => {
    setActive(p)
    setUserExpr(p.starter_wrong)
    setTrueExpr(p.true_expr)
    setVariable(p.variable)
    void runCompile(p.starter_wrong, p.true_expr, p.variable, p.domain, p.scene)
  }

  const scrubFromClientX = (clientX: number) => {
    const c = canvasRef.current
    if (!c || !result || !result.xs.length) return
    const rect = c.getBoundingClientRect()
    const padFrac = 34 / 620
    const rel = (clientX - rect.left) / (rect.width || 1)
    const frac = Math.max(0, Math.min(1, (rel - padFrac) / (1 - 2 * padFrac)))
    frameRef.current = Math.round(frac * (result.xs.length - 1))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.code === 'Space') {
        e.preventDefault()
        setPlaying((p) => !p)
      } else if (e.key === 'r' || e.key === 'R') {
        frameRef.current = 0
      } else if (e.key === 'ArrowRight' && result?.xs.length) {
        e.preventDefault()
        setPlaying(false)
        frameRef.current = Math.min(result.xs.length - 1, frameRef.current + 1)
      } else if (e.key === 'ArrowLeft' && result?.xs.length) {
        e.preventDefault()
        setPlaying(false)
        frameRef.current = Math.max(0, frameRef.current - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [result])

  // 60fps zero-rerender requestAnimationFrame canvas loop (pauses when tab hidden or scrubbing)
  useEffect(() => {
    const c = canvasRef.current
    if (!c || !result) return
    const w = 620
    const h = 256
    const dpr = window.devicePixelRatio || 1
    c.width = w * dpr
    c.height = h * dpr
    const ctx = c.getContext('2d')
    if (!ctx) return

    const pad = 34
    const xs = result.xs
    const allY = [...result.y_true, ...result.y_user].filter((v): v is number => v !== null)
    let yMin = Math.min(...allY, 0)
    let yMax = Math.max(...allY, 1)
    if (Math.abs(yMax - yMin) < 1e-4) { yMin -= 1; yMax += 1 }
    const x0 = xs[0]
    const x1 = xs[xs.length - 1] || 1
    const sx = (x: number) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - pad * 2)
    const sy = (y: number) => h - pad - ((y - yMin) / (yMax - yMin || 1)) * (h - pad * 2)

    const cs = getComputedStyle(document.documentElement)
    const cAccent = cs.getPropertyValue('--ed-accent').trim() || '#2D6A4F'
    const cDanger = cs.getPropertyValue('--ed-danger').trim() || '#B42318'
    const cMuted = cs.getPropertyValue('--muted').trim() || '#5c665f'
    const cLine = cs.getPropertyValue('--line-strong').trim() || 'rgba(120,130,150,0.35)'

    let rafId = 0
    let lastTick = 0

    const render = (now: number) => {
      if (!document.hidden && playingRef.current && !scrubbingRef.current && now - lastTick >= 55) {
        frameRef.current = (frameRef.current + 1) % xs.length
        lastTick = now
      }
      const frame = frameRef.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      // Subtle axes + zero line
      ctx.strokeStyle = cLine
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(pad, h - pad); ctx.lineTo(w - pad, h - pad)
      ctx.moveTo(pad, pad); ctx.lineTo(pad, h - pad)
      ctx.stroke()

      if (yMin < 0 && yMax > 0) {
        ctx.save()
        ctx.setLineDash([3, 3])
        ctx.beginPath(); ctx.moveTo(pad, sy(0)); ctx.lineTo(w - pad, sy(0)); ctx.stroke()
        ctx.restore()
      }

      // Faint full-domain preview ghost so scrubbing feels anchored
      const drawGhost = (ys: (number | null)[], color: string) => {
        ctx.save()
        ctx.globalAlpha = 0.16
        ctx.strokeStyle = color
        ctx.lineWidth = 1.5
        ctx.beginPath()
        let started = false
        for (let i = 0; i < xs.length; i++) {
          const y = ys[i]
          if (y === null) { started = false; continue }
          const px = sx(xs[i]), py = sy(y)
          if (!started) { ctx.moveTo(px, py); started = true } else ctx.lineTo(px, py)
        }
        ctx.stroke()
        ctx.restore()
      }
      drawGhost(result.y_true, cAccent)
      drawGhost(result.y_user, cDanger)

      const drawSeries = (ys: (number | null)[], color: string, dash: number[] = []) => {
        ctx.save()
        ctx.strokeStyle = color
        ctx.lineWidth = 2.4
        ctx.setLineDash(dash)
        ctx.beginPath()
        let started = false
        for (let i = 0; i <= frame && i < xs.length; i++) {
          const y = ys[i]
          if (y === null) { started = false; continue }
          const px = sx(xs[i]), py = sy(y)
          if (!started) { ctx.moveTo(px, py); started = true } else ctx.lineTo(px, py)
        }
        ctx.stroke()
        ctx.restore()
      }

      drawSeries(result.y_true, cAccent)
      drawSeries(result.y_user, cDanger, [6, 4])

      const yt = result.y_true[frame]
      const yu = result.y_user[frame]
      const px = sx(xs[frame])

      // Vertical scrub cursor hairline
      ctx.save()
      ctx.strokeStyle = cLine
      ctx.setLineDash([2, 3])
      ctx.beginPath(); ctx.moveTo(px, pad); ctx.lineTo(px, h - pad); ctx.stroke()
      ctx.restore()

      let deltaTxt = ''
      if (yt !== null && yu !== null) {
        ctx.strokeStyle = 'rgba(180,35,24,0.45)'
        ctx.lineWidth = 1.8
        ctx.beginPath(); ctx.moveTo(px, sy(yt)); ctx.lineTo(px, sy(yu)); ctx.stroke()
        deltaTxt = `  |Δy| = ${Math.abs(yu - yt).toFixed(2)}`
      }
      if (yt !== null) { ctx.fillStyle = cAccent; ctx.beginPath(); ctx.arc(px, sy(yt), 5, 0, Math.PI * 2); ctx.fill() }
      if (yu !== null) { ctx.fillStyle = cDanger; ctx.beginPath(); ctx.arc(px, sy(yu), 5, 0, Math.PI * 2); ctx.fill() }

      ctx.font = '11.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillStyle = cAccent; ctx.fillText('● Reality', pad + 6, 18)
      ctx.fillStyle = cDanger; ctx.fillText('● Your Universe', pad + 92, 18)
      ctx.fillStyle = cMuted; ctx.fillText(`${result.variable} = ${xs[frame].toFixed(2)}${deltaTxt}`, w - pad - 190, 18)
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillStyle = cMuted
      ctx.fillText(`${x0}`, pad, h - 10)
      ctx.fillText(`${x1}`, w - pad - 18, h - 10)
      ctx.fillText('Drag to scrub', w / 2 - 36, h - 10)
      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(rafId)
  }, [result])

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Counterfactual equation compiler</span>
          <h2>Compile your candidate law beside reality</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

      <div className="cf-presets">
        {presets.map((p) => (
          <button key={p.id} type="button" className={`cf-chip${active?.id === p.id ? ' is-on' : ''}`} onClick={() => selectPreset(p)}>
            {p.title}
          </button>
        ))}
      </div>

      {active && <p className="ed-serif-q">{active.prompt}</p>}

      <form
        className="cf-inputs"
        onSubmit={(e) => {
          e.preventDefault()
          void runCompile(userExpr, trueExpr, variable, active?.domain ?? [0, 5], active?.scene ?? 'curve')
        }}
      >
        <label>
          <span>Your candidate equation (in <code>{variable}</code>)</span>
          <input value={userExpr} onChange={(e) => setUserExpr(e.target.value)} placeholder="e.g. 0.5 * 10 * sin(π/6) * t²" />
        </label>
        <button type="submit" className="ed-primary">
          Compile <kbd>↵</kbd>
        </button>
        <button type="button" className="ed-ghost" onClick={() => setPlaying((p) => !p)} title="Play / Pause (Space)">
          {playing ? <Pause aria-hidden="true" size={13} /> : <Play aria-hidden="true" size={13} />}
        </button>
        <button type="button" className="ed-ghost" onClick={() => { frameRef.current = 0; setPlaying(true) }} title="Replay">
          <RotateCcw aria-hidden="true" size={13} />
        </button>
      </form>

      {err && <div className="mui-callout mui-callout-warn">{err}</div>}

      <canvas
        ref={canvasRef}
        className="cf-canvas"
        style={{ cursor: 'ew-resize' }}
        onPointerDown={(e) => {
          scrubbingRef.current = true
          setPlaying(false)
          e.currentTarget.setPointerCapture(e.pointerId)
          scrubFromClientX(e.clientX)
        }}
        onPointerMove={(e) => { if (scrubbingRef.current) scrubFromClientX(e.clientX) }}
        onPointerUp={() => { scrubbingRef.current = false }}
      />

      {result && (
        <div className="ed-section">
          {result.match ? (
            <div className="mui-callout mui-callout-ok">
              <strong>Universe matches reality.</strong> Your equation obeys the exact physical law across the domain.
            </div>
          ) : (
            result.violations.map((v, i) => (
              <div key={i} className="mui-callout mui-callout-warn">
                <strong>{v.title}:</strong> {v.detail}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
