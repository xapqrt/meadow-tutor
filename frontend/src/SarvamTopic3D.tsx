import { useCallback, useEffect, useRef, useState } from "react"
import { Box, Loader2, RotateCcw } from "lucide-react"

/** 3D study visual (Dec 25 22:07 directive): a spinnable constellation of the
 * topic's exam formulas. Data comes from /api/sarvam/formula-drill (mock provider
 * keyless, live on the Sarvam key); layout and projection are pure keyless math,
 * rendering is CSS 3D, so there is no new dependency. */

export type FormulaItem = { formula: string; blanked: string; answer: string; hint: string }

import { readRecentTopics, rememberTopic } from "./recentTopics"
import { copyText } from "./clipboard"

export type DrillData = { topic: string; items: FormulaItem[] }

/** Adapter between the /api/sarvam/formula-drill JSON and the card. */
export function normalizeFormulaDrill(data: unknown): DrillData | null {
  if (!data || typeof data !== "object") return null
  const d = data as Record<string, unknown>
  if (typeof d.topic !== "string" || d.topic.trim().length === 0) return null
  if (!Array.isArray(d.items)) return null
  const items: FormulaItem[] = []
  for (const raw of d.items) {
    if (!raw || typeof raw !== "object") continue
    const it = raw as Record<string, unknown>
    const formula = typeof it.formula === "string" ? it.formula.trim() : ""
    const blanked = typeof it.blanked === "string" ? it.blanked.trim() : ""
    const answer = typeof it.answer === "string" ? it.answer.trim() : ""
    const hint = typeof it.hint === "string" ? it.hint.trim() : ""
    if (formula && blanked && answer) items.push({ formula, blanked, answer, hint })
  }
  if (items.length === 0) return null
  return { topic: d.topic.trim(), items }
}

export type Node3 = { x: number; y: number; z: number; label: string; sub: string; kind: "topic" | "formula"; idx?: number; answer?: string }

const RADIUS = 130

/** Deterministic layout: the topic at the origin, formulas spread evenly on a
 * sphere by the golden-angle spiral (same input, same sky, every time). */
export function layoutNodes(topic: string, items: FormulaItem[]): Node3[] {
  const nodes: Node3[] = [{ x: 0, y: 0, z: 0, label: topic, sub: "", kind: "topic" }]
  const n = items.length
  for (let i = 0; i < n; i++) {
    const k = i + 1
    const inc = Math.acos(1 - (2 * k) / (n + 1))
    const az = k * 2.399963  // golden angle in radians
    nodes.push({
      x: RADIUS * Math.sin(inc) * Math.cos(az),
      y: RADIUS * Math.cos(inc),
      z: RADIUS * Math.sin(inc) * Math.sin(az),
      label: items[i].blanked,
      sub: items[i].hint,
      kind: "formula",
      idx: i,
      answer: items[i].answer,
    })
  }
  return nodes
}

export type Projected = { sx: number; sy: number; depth: number; node: Node3 }

/** Rotate the layout by yaw (around Y) then pitch (around X) and project.
 * depth is the rotated z, larger means closer to the viewer. */
export function rotateProject(nodes: Node3[], yaw: number, pitch: number): Projected[] {
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const out: Projected[] = []
  for (const nd of nodes) {
    const x1 = nd.x * cy + nd.z * sy
    const z1 = -nd.x * sy + nd.z * cy
    const y2 = nd.y * cp - z1 * sp
    const z2 = nd.y * sp + z1 * cp
    out.push({ sx: x1, sy: y2, depth: z2, node: nd })
  }
  return out.sort((a, b) => a.depth - b.depth)  // far first so near paints on top
}

/** Motion pass (Dec 26): while the card is offscreen every animation inside
 * it pauses (IntersectionObserver toggles the class); prefers-reduced-motion
 * is honored in CSS. Pure helper for tests. */
export function cardClass(visible: boolean): string {
  return visible ? "t3d" : "t3d t3d-off"
}

export function SarvamTopic3D() {
  const [topic, setTopic] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [drill, setDrill] = useState<DrillData | null>(null)
  const [yaw, setYaw] = useState(0)
  const [pitch, setPitch] = useState(0)
  const [labels, setLabels] = useState(false)
  const [sel, setSel] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<number | null>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(0)
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => { setRecent(readRecentTopics()) }, [])
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [onscreen, setOnscreen] = useState(true)
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) setOnscreen(en.isIntersecting)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  async function buildTopic(t: string) {
    if (!t || busy) return
    setBusy(true); setErr(""); setDrill(null)
    try {
      const res = await fetch("/api/sarvam/formula-drill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: t }),
      })
      if (!res.ok) throw new Error(res.statusText)
      const n = normalizeFormulaDrill(await res.json())
      if (!n) throw new Error("No formulas came back")
      setDrill(n); setYaw(0.6); setPitch(-0.35); setSel(null)
      setRecent(rememberTopic(t))
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not build the 3D view")
    } finally {
      setBusy(false)
    }
  }
  const go = () => { void buildTopic(topic) }
  const pick = (t: string) => { setTopic(t); void buildTopic(t) }

  const onDown = useCallback((e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY }
    moved.current = 0
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }, [])
  const onMove = useCallback((e: React.PointerEvent) => {
    if (!drag.current) return
    const dx = e.clientX - drag.current.x
    const dy = e.clientY - drag.current.y
    moved.current += Math.abs(dx) + Math.abs(dy)
    drag.current = { x: e.clientX, y: e.clientY }
    setYaw((y) => y + dx * 0.008)
    setPitch((p) => Math.max(-1.2, Math.min(1.2, p + dy * 0.008)))
  }, [])
  const onUp = useCallback(() => { drag.current = null }, [])
  const doCopy = useCallback(async () => {
    if (sel === null || !drill) return
    const ok = await copyText(drill.items[sel].formula)
    setCopied(ok)
    if (ok) {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 1400)
    }
  }, [sel, drill])

  const onKey = useCallback((e: React.KeyboardEvent) => {
    const step = 0.15
    if (e.key === "ArrowLeft") setYaw((y) => y - step)
    else if (e.key === "ArrowRight") setYaw((y) => y + step)
    else if (e.key === "ArrowUp") setPitch((p) => Math.max(-1.2, p - step))
    else if (e.key === "ArrowDown") setPitch((p) => Math.min(1.2, p + step))
    else if (e.key === "c" || e.key === "C") {
      void doCopy()
      return
    }
    else if (e.key === "Escape") setSel(null)
    else return
    e.preventDefault()
  }, [doCopy])

  const nodes = drill ? layoutNodes(drill.topic, drill.items) : []
  const proj = nodes.length ? rotateProject(nodes, yaw, pitch) : []

  return (
    <div className={cardClass(onscreen)} ref={rootRef}>
      <div className="cheat-head">
        <Box aria-hidden="true" size={16} />
        <span className="cheat-sec-title">3D formula sky</span>
      </div>
      <div className="eli5-row">
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") go() }}
          placeholder="topic, e.g. thermodynamics"
          aria-label="topic for the 3D formula sky"
        />
        <button className="btn" onClick={go} disabled={busy}>
          {busy ? <Loader2 aria-hidden="true" size={14} className="spin" /> : "Build"}
        </button>
      </div>
      {recent.length > 0 && (
        <div className="t3d-chips" aria-label="recent topics, one tap rebuilds">
          {recent.map((rt) => (
            <button key={rt} className="t3d-chip" onClick={() => pick(rt)} disabled={busy}>
              {rt}
            </button>
          ))}
        </div>
      )}
      {err && <p className="muted small" aria-live="polite">{err}</p>}
      {drill && (
        <>
        <div
          className="t3d-stage"
          tabIndex={0}
          role="img"
          aria-label={`3D sky of ${drill.items.length} formulas for ${drill.topic}; drag or arrow keys to spin, click a formula for its concept, c copies the selected formula`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerLeave={onUp}
          onKeyDown={onKey}
        >
          <div className="t3d-scene">
            {proj.map((p, i) =>
              p.node.kind === "topic" ? (
                <div
                  key={i}
                  className="t3d-node t3d-center"
                  style={{
                    left: `calc(50% + ${p.sx.toFixed(1)}px)`,
                    top: `calc(50% + ${p.sy.toFixed(1)}px)`,
                    opacity: 0.35 + 0.65 * ((p.depth + RADIUS) / (2 * RADIUS)),
                    zIndex: Math.round(50 + p.depth),
                    transform: `translate(-50%, -50%) scale(${(0.8 + 0.3 * ((p.depth + RADIUS) / (2 * RADIUS))).toFixed(3)})`,
                  }}
                >
                  <span className="t3d-formula">{p.node.label}</span>
                </div>
              ) : (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  aria-pressed={sel === p.node.idx}
                  className={sel === p.node.idx ? "t3d-node t3d-selected" : "t3d-node"}
                  style={{
                    left: `calc(50% + ${p.sx.toFixed(1)}px)`,
                    top: `calc(50% + ${p.sy.toFixed(1)}px)`,
                    opacity: 0.35 + 0.65 * ((p.depth + RADIUS) / (2 * RADIUS)),
                    zIndex: Math.round(50 + p.depth),
                    transform: `translate(-50%, -50%) scale(${(0.8 + 0.3 * ((p.depth + RADIUS) / (2 * RADIUS))).toFixed(3)})`,
                  }}
                  onClick={() => { if (moved.current < 6) setSel((v) => (v === p.node.idx ? null : p.node.idx!)) }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel((v) => (v === p.node.idx ? null : p.node.idx!)) } }}
                >
                  <span className="t3d-formula">{labels && p.node.answer ? p.node.answer : p.node.label}</span>
                  {p.node.sub && <span className="t3d-hint">{p.node.sub}</span>}
                </div>
              )
            )}
          </div>
          <button
            className="btn t3d-reset"
            onClick={() => { setYaw(0.6); setPitch(-0.35) }}
            title="reset view"
          >
            <RotateCcw aria-hidden="true" size={13} />
            reset
          </button>
          <button
            className="btn t3d-answers"
            onClick={() => setLabels((v) => !v)}
            aria-pressed={labels}
            title="show answers on the stars"
          >
            {labels ? "hide answers" : "answers"}
          </button>
        </div>
        {sel !== null && (
          <div className="t3d-detail" role="status">
            <strong>{drill.items[sel].formula}</strong>
            <span className="t3d-detail-answer">= {drill.items[sel].answer}</span>
            {drill.items[sel].hint && <span className="t3d-detail-hint">{drill.items[sel].hint}</span>}
            <button
              className="t3d-copy"
              onClick={doCopy}
              title="copy the formula"
              aria-label={"copy formula " + drill.items[sel].formula}
            >
              {copied ? "copied ✓" : "copy"}
            </button>
            <span className="t3d-detail-keys">← → spin · esc close · c copy</span>
          </div>
        )}
        </>
      )}
      {!drill && !err && !busy && (
        <p className="muted small">Spin the topic&apos;s exam formulas in 3D: drag to rotate, arrow keys work too.</p>
      )}
    </div>
  )
}
