import { useCallback, useEffect, useRef, useState } from "react"
import { GitBranch, Loader2, RotateCcw } from "lucide-react"
import { api } from "./api"
import { cardClass, rotateProject, type Node3, type Projected } from "./SarvamTopic3D"

/** 3D topic tree (work queue Dec 26): the whole library as one spinnable map.
 * Subjects sit on the outer ring, each subject's chapters form its inner ring,
 * and each chapter's documents hang as leaves. Layout and projection are pure
 * keyless math rendered with CSS 3D, so there is no new dependency and no
 * model key needed. */

export type LibDoc = { id: number; name: string; kind: string; subject: string | null; chapter: string | null }

export type ChapterBranch = { chapter: string; docs: { id: number; name: string; kind: string }[] }
export type SubjectTree = { subject: string; chapters: ChapterBranch[]; total: number }

export const DOC_CAP = 8
export const CHAPTER_CAP = 8
export const SUBJECT_RING = 300
export const CHAPTER_RING = 120
export const DOC_RING = 85
export const SPAN = SUBJECT_RING + CHAPTER_RING + DOC_RING

/** The Today embed renders the same ring geometry inside a 240px-tall clipped
 * stage; scaling the projection keeps the outermost plates inside it instead
 * of clipping them at the edges. */
export const TREE_SCALE = 0.75

/** Pure embed projection: ring geometry scaled to the embed and recentered, so
 * a short one-subject chain (a small library) sits mid-stage instead of hugging
 * one edge. Same math the component renders, exported for tests. */
export function embedProject(nodes: Node3[], yaw: number, pitch: number): Projected[] {
  const scaled = nodes.length
    ? rotateProject(nodes, yaw, pitch).map((p) => ({ ...p, sx: p.sx * TREE_SCALE, sy: p.sy * TREE_SCALE }))
    : []
  const sxMid = scaled.length ? (Math.min(...scaled.map((q) => q.sx)) + Math.max(...scaled.map((q) => q.sx))) / 2 : 0
  const syMid = scaled.length ? (Math.min(...scaled.map((q) => q.sy)) + Math.max(...scaled.map((q) => q.sy))) / 2 : 0
  return declutterEmbed(scaled.map((p) => ({ ...p, sx: p.sx - sxMid, sy: p.sy - syMid })))
}

/** Approximate screen-space plate box for the embed declutter pass: label width
 * from the 11.5px mono face plus padding, capped at the CSS max-width, and a
 * half-height covering the one-line hint. Pure, so tests can pin it. */
export function plateBox(p: Projected): { x0: number; x1: number; halfH: number } {
  const w = Math.min(180, p.node.label.length * 4.7 + 20)
  return { x0: p.sx - w / 2, x1: p.sx + w / 2, halfH: p.node.sub ? 21 : 14 }
}

/** Largest single-plate nudge the embed declutter may apply, so a crowded
 * library still stays inside the clipped 240px stage. */
export const EMBED_PUSH_CAP = 48

/** Screen-space declutter for the embed: plates whose boxes overlap
 * horizontally get nudged apart vertically (swept bottom-up), so a chain's
 * subject/chapter/doc plates stop stacking on one spot when the tree projects
 * flat. Each plate moves at most EMBED_PUSH_CAP off its projected spot, so a
 * very crowded library can keep small overlaps instead of spilling out of the
 * clipped 240px stage. Recentred afterwards, so the cloud sits mid-stage. */
export function declutterEmbed(proj: Projected[]): Projected[] {
  if (proj.length < 2) return proj
  const out = proj.map((p) => ({ ...p }))
  const base = out.map((p) => p.sy)
  const box = out.map(plateBox)
  const order = out.map((_, i) => i).sort((a, b) => out[a].sy - out[b].sy)
  const GAP = 6
  for (let oi = 1; oi < order.length; oi++) {
    const i = order[oi]
    for (let oj = 0; oj < oi; oj++) {
      const j = order[oj]
      if (box[i].x1 <= box[j].x0 || box[j].x1 <= box[i].x0) continue
      const need = out[j].sy + box[j].halfH + box[i].halfH + GAP
      if (out[i].sy < need) out[i].sy = Math.min(need, base[i] + EMBED_PUSH_CAP)
    }
  }
  const syMid = (Math.min(...out.map((q) => q.sy)) + Math.max(...out.map((q) => q.sy))) / 2
  for (const p of out) p.sy -= syMid
  return out
}

/** Adapter between GET /api/library and the tree. Grouping is deterministic:
 * null subjects land under "Unsorted", null chapters under "General", both
 * lists sort by name, and each branch is capped so one huge chapter cannot
 * drown the sky. */
export function normalizeLibrary(rows: unknown): SubjectTree[] {
  if (!Array.isArray(rows)) return []
  const bySubject = new Map<string, Map<string, { id: number; name: string; kind: string }[]>>()
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue
    const d = raw as Record<string, unknown>
    const id = typeof d.id === "number" ? d.id : null
    const name = typeof d.name === "string" ? d.name.trim() : ""
    if (id === null || !name) continue
    const subject = typeof d.subject === "string" && d.subject.trim() ? d.subject.trim() : "Unsorted"
    const chapter = typeof d.chapter === "string" && d.chapter.trim() ? d.chapter.trim() : "General"
    const kind = typeof d.kind === "string" ? d.kind : "doc"
    let chapters = bySubject.get(subject)
    if (!chapters) {
      chapters = new Map()
      bySubject.set(subject, chapters)
    }
    let docs = chapters.get(chapter)
    if (!docs) {
      docs = []
      chapters.set(chapter, docs)
    }
    docs.push({ id, name, kind })
  }
  const trees: SubjectTree[] = []
  for (const [subject, chapters] of bySubject) {
    const list: ChapterBranch[] = [...chapters.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([chapter, docs]) => ({
        chapter,
        docs: docs.sort((a, b) => a.name.localeCompare(b.name)).slice(0, DOC_CAP),
      }))
    list.sort((a, b) => a.chapter.localeCompare(b.chapter))
    trees.push({
      subject,
      chapters: list.slice(0, CHAPTER_CAP),
      total: list.reduce((n, c) => n + c.docs.length, 0),
    })
  }
  return trees.sort((a, b) => b.total - a.total || a.subject.localeCompare(b.subject))
}

/** Deterministic layout by the golden-angle spiral, same input same sky:
 * subjects on the wide ring, chapters on a tight ring around their subject,
 * documents fanned further out from their chapter. */
export function treeLayout(groups: SubjectTree[]): Node3[] {
  const nodes: Node3[] = []
  const n = Math.max(groups.length, 1)
  groups.forEach((g, gi) => {
    const inc = Math.acos(1 - (2 * (gi + 1)) / (n + 1))
    const az = (gi + 1) * 2.399963
    const sx = SUBJECT_RING * Math.sin(inc) * Math.cos(az)
    const sy = SUBJECT_RING * Math.cos(inc)
    const sz = SUBJECT_RING * Math.sin(inc) * Math.sin(az)
    nodes.push({ x: sx, y: sy, z: sz, label: g.subject, sub: `${g.total} docs`, kind: "topic" })
    const m = Math.max(g.chapters.length, 1)
    g.chapters.forEach((ch, ci) => {
      const cinc = Math.acos(1 - (2 * (ci + 1)) / (m + 1))
      const caz = (ci + 1) * 2.399963
      const cx = sx + CHAPTER_RING * Math.sin(cinc) * Math.cos(caz)
      const cy = sy + CHAPTER_RING * Math.cos(cinc)
      const cz = sz + CHAPTER_RING * Math.sin(cinc) * Math.sin(caz)
      nodes.push({ x: cx, y: cy, z: cz, label: ch.chapter, sub: `${ch.docs.length} docs`, kind: "formula" })
      const k = Math.max(ch.docs.length, 1)
      ch.docs.forEach((d, di) => {
        const dinc = Math.acos(1 - (2 * (di + 1)) / (k + 1))
        const daz = (di + 1) * 2.399963
        nodes.push({
          x: cx + DOC_RING * Math.sin(dinc) * Math.cos(daz),
          y: cy + DOC_RING * Math.cos(dinc),
          z: cz + DOC_RING * Math.sin(dinc) * Math.sin(daz),
          label: d.name,
          sub: d.kind,
          kind: "formula",
        })
      })
    })
  })
  return nodes
}

export function TopicTree3D() {
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  const [trees, setTrees] = useState<SubjectTree[] | null>(null)
  const [yaw, setYaw] = useState(0.6)
  const [pitch, setPitch] = useState(-0.3)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [onscreen, setOnscreen] = useState(true)

  useEffect(() => {
    let alive = true
    api
      .library()
      .then((rows) => {
        if (!alive) return
        const t = normalizeLibrary(rows)
        setTrees(t)
        setBusy(false)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setErr(e instanceof Error ? e.message : "Could not load the library")
        setBusy(false)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) setOnscreen(e.isIntersecting)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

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
  const onUp = useCallback(() => {
    drag.current = null
  }, [])
  const onKey = useCallback((e: React.KeyboardEvent) => {
    const step = 0.15
    if (e.key === "ArrowLeft") setYaw((y) => y - step)
    else if (e.key === "ArrowRight") setYaw((y) => y + step)
    else if (e.key === "ArrowUp") setPitch((p) => Math.max(-1.2, p - step))
    else if (e.key === "ArrowDown") setPitch((p) => Math.min(1.2, p + step))
    else return
    e.preventDefault()
  }, [])

  const nodes = trees && trees.length > 0 ? treeLayout(trees) : []
  const proj = embedProject(nodes, yaw, pitch)

  return (
    <div className={cardClass(onscreen)} ref={rootRef} tabIndex={0} onKeyDown={onKey}>
      <div className="cheat-head">
        <GitBranch aria-hidden="true" size={16} />
        <span className="cheat-sec-title">3D topic tree</span>
      </div>
      {busy && (
        <p className="muted small" aria-live="polite">
          <Loader2 aria-hidden="true" size={14} className="spin" /> Mapping your library…
        </p>
      )}
      {!busy && err && (
        <p className="muted small" aria-live="polite">
          {err}
        </p>
      )}
      {!busy && !err && trees && trees.length === 0 && (
        <p className="muted small">Your library is empty. Add a chapter and it turns into a 3D map here.</p>
      )}
      {!busy && !err && trees && trees.length > 0 && (
        <>
          <p className="muted small">
            {trees.length} {trees.length === 1 ? "subject" : "subjects"}, {nodes.length} nodes. Drag to spin, arrows
            work too.
          </p>
          <div className="t3d-stage t3d-tree" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
            <div className="t3d-scene">
            {proj.map((p, i) => (
              <div
                key={i}
                className={p.node.kind === "topic" ? "t3d-node t3d-root" : "t3d-node"}
                style={{
                  left: `calc(50% + ${p.sx.toFixed(1)}px)`,
                  top: `calc(50% + ${p.sy.toFixed(1)}px)`,
                  opacity: 0.35 + 0.65 * ((p.depth + SPAN) / (2 * SPAN)),
                  zIndex: Math.round(50 + p.depth),
                  transform: `translate(-50%, -50%) scale(${(0.8 + 0.3 * ((p.depth + SPAN) / (2 * SPAN))).toFixed(3)})`,
                }}
              >
                <span className="t3d-formula">{p.node.label}</span>
                {p.node.sub && <span className="t3d-hint">{p.node.sub}</span>}
              </div>
            ))}
            </div>
          </div>
          <button
            className="btn t3d-reset"
            onClick={() => {
              setYaw(0.6)
              setPitch(-0.3)
            }}
            title="reset view"
          >
            <RotateCcw aria-hidden="true" size={13} />
            reset
          </button>
        </>
      )}
    </div>
  )
}

export default TopicTree3D
