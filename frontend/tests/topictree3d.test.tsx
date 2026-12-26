import React from 'react'
import { test as vt, expect as ve } from "vitest"
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { normalizeLibrary, treeLayout, DOC_CAP, CHAPTER_CAP, type SubjectTree } from '../src/TopicTree3D'
import { TopicTree3D } from '../src/TopicTree3D'

const lib = [
  { id: 3, name: 'Waves sheet', kind: 'pdf', subject: 'Physics', chapter: 'Oscillations' },
  { id: 1, name: 'Kinematics notes', kind: 'pdf', subject: 'Physics', chapter: 'Motion' },
  { id: 2, name: 'Organic map', kind: 'pdf', subject: 'Chemistry', chapter: null },
  { id: 4, name: 'Loose scan', kind: 'img', subject: null, chapter: null },
]

describe('topic tree adapter', () => {
  it('groups by subject then chapter, nulls land in Unsorted/General, sorted', () => {
    const t = normalizeLibrary(lib)
    expect(t.map((g) => g.subject)).toEqual(['Physics', 'Chemistry', 'Unsorted'])
    expect(t[0].chapters.map((c) => c.chapter)).toEqual(['Motion', 'Oscillations'])
    expect(t[1].chapters[0].chapter).toEqual('General')
    expect(t[2].total).toEqual(1)
  })

  it('ignores malformed rows and caps big chapters', () => {
    const many = Array.from({ length: DOC_CAP + 3 }, (_, i) => ({
      id: 100 + i, name: `d${i}`, kind: 'pdf', subject: 'Maths', chapter: 'Huge',
    }))
    const t = normalizeLibrary([null, { id: 'x' }, ...many])
    expect(t).toHaveLength(1)
    expect(t[0].chapters[0].docs).toHaveLength(DOC_CAP)
    expect(normalizeLibrary('nope')).toEqual([])
  })

  it('respects the chapter cap', () => {
    const many = Array.from({ length: CHAPTER_CAP + 4 }, (_, i) => ({
      id: 200 + i, name: `c${i}`, kind: 'pdf', subject: 'Bio', chapter: `ch${i}`,
    }))
    const t: SubjectTree[] = normalizeLibrary(many)
    expect(t[0].chapters).toHaveLength(CHAPTER_CAP)
  })
})

describe('topic tree layout', () => {
  it('is deterministic and counts every node', () => {
    const groups = normalizeLibrary(lib)
    const a = treeLayout(groups)
    const b = treeLayout(normalizeLibrary(lib))
    expect(a).toEqual(b)
    // Physics 1+2+2, Chemistry 1+1+1, Unsorted 1+1+1
    expect(a).toHaveLength(5 + 3 + 3)
    expect(a.filter((n) => n.kind === 'topic')).toHaveLength(3)
  })
})

describe('topic tree card', () => {
  it('renders its shell while loading and the empty-state note for an empty library', () => {
    const html = renderToStaticMarkup(<TopicTree3D />)
    expect(html).toContain('3D topic tree')
    expect(html).toContain('Mapping')
  })
})

vt("tree embed projection stays inside the clipped 240px stage", async () => {
  const { treeLayout } = await import("../src/TopicTree3D")
  const mod = await import("../src/TopicTree3D")
  const nodes = treeLayout([{ subject: "Physics", chapters: [{ chapter: "Oscillations", docs: [{ id: 1, name: "main.pdf", kind: "doc" }] }], total: 1 }])
  const proj = mod.embedProject(nodes, 0.6, -0.3)
  const maxAbs = Math.max(...proj.map((p) => Math.abs(p.sy)))
  ve(maxAbs).toBeLessThanOrEqual(118)
  const syMid = (Math.min(...proj.map((p) => p.sy)) + Math.max(...proj.map((p) => p.sy))) / 2
  const sxMid = (Math.min(...proj.map((p) => p.sx)) + Math.max(...proj.map((p) => p.sx))) / 2
  ve(Math.abs(syMid)).toBeLessThan(1)
  ve(Math.abs(sxMid)).toBeLessThan(1)
})
