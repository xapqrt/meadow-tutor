import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { cardClass, layoutNodes, normalizeFormulaDrill, rotateProject } from "../src/SarvamTopic3D"

const good = {
  topic: "thermodynamics",
  items: [
    { formula: "PV = nRT", blanked: "PV = n____", answer: "RT", hint: "starts with R" },
    { formula: "dU = Q - W", blanked: "dU = ____ - W", answer: "Q", hint: "starts with Q" },
    { formula: "dS >= dQ/T", blanked: "dS >= dQ/____", answer: "T", hint: "starts with T" },
  ],
}

describe("normalizeFormulaDrill", () => {
  it("keeps a good payload", () => {
    const n = normalizeFormulaDrill(good)
    expect(n).toEqual({ topic: "thermodynamics", items: good.items })
  })
  it("drops junk shapes and empty items, never crashes", () => {
    expect(normalizeFormulaDrill(null)).toBe(null)
    expect(normalizeFormulaDrill({})).toBe(null)
    expect(normalizeFormulaDrill({ topic: 1, items: [] })).toBe(null)
    expect(normalizeFormulaDrill({ topic: "T", items: "nope" })).toBe(null)
    expect(normalizeFormulaDrill({ topic: "T", items: [{ formula: 1 }] })).toBe(null)
    expect(normalizeFormulaDrill({ topic: "T", items: [{ formula: "f" }] })).toBe(null)
  })
})

describe("layoutNodes", () => {
  it("puts the topic at the origin and spreads formulas deterministically", () => {
    const a = layoutNodes("T", good.items)
    const b = layoutNodes("T", good.items)
    expect(a).toEqual(b)
    expect(a).toHaveLength(4)
    expect(a[0]).toMatchObject({ x: 0, y: 0, z: 0, kind: "topic" })
    for (const nd of a.slice(1)) {
      expect(Number.isFinite(nd.x) && Number.isFinite(nd.y) && Number.isFinite(nd.z)).toBe(true)
      expect(Math.hypot(nd.x, nd.y, nd.z)).toBeCloseTo(130, 5)
    }
    const keys = new Set(a.slice(1).map((d) => `${d.x},${d.y},${d.z}`))
    expect(keys.size).toBe(3)
  })
  it("handles one formula and a big deck without NaN", () => {
    for (const n of [1, 5, 30]) {
      const items = Array.from({ length: n }, (_, i) => ({ formula: `f${i}`, blanked: `b${i}`, answer: "a", hint: "h" }))
      for (const nd of layoutNodes("T", items)) {
        expect(Number.isFinite(nd.x) && Number.isFinite(nd.y) && Number.isFinite(nd.z)).toBe(true)
      }
    }
  })
})

describe("rotateProject", () => {
  it("rotates deterministically, keeps all nodes, sorts far to near", () => {
    const nodes = layoutNodes("T", good.items)
    const a = rotateProject(nodes, 0, 0)
    const b = rotateProject(nodes, 0, 0)
    expect(a).toEqual(b)
    expect(a).toHaveLength(4)
    for (const p of a) expect(Number.isFinite(p.sx) && Number.isFinite(p.sy) && Number.isFinite(p.depth)).toBe(true)
    for (let i = 1; i < a.length; i++) expect(a[i - 1].depth).toBeLessThanOrEqual(a[i].depth)
    expect(a.find((p) => p.node.kind === "topic")!.sx).toBe(0)
  })
  it("moving yaw moves nodes and wild angles stay finite", () => {
    const nodes = layoutNodes("T", good.items)
    const p0 = rotateProject(nodes, 0, 0)
    const p1 = rotateProject(nodes, 0.7, 0)
    expect(p0.some((p, i) => p.sx !== p1[i].sx)).toBe(true)
    for (const p of rotateProject(nodes, 3.3, 9)) {
      expect(Number.isFinite(p.sx) && Number.isFinite(p.sy)).toBe(true)
    }
  })
})

describe("cardClass (t3d motion pass)", () => {
  it("runs onscreen and pauses every animation offscreen", () => {
    expect(cardClass(true)).toBe("t3d")
    expect(cardClass(false)).toBe("t3d t3d-off")
  })
})

describe("t3d motion CSS", () => {
  const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8")
  it("pauses the card while it is offscreen", () => {
    expect(css).toMatch(/\.t3d\.t3d-off[^{]*\{[^}]*animation-play-state:\s*paused/)
  })
  it("honors prefers-reduced-motion inside the stage", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.t3d-stage[^@]*animation:\s*none/)
  })
})
