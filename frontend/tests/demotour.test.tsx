import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DEMO_TOUR_STEPS, mockCardIndex, SarvamDemoTour, tourAutoStart, tourNext, tourPrev, tourStart } from '../src/SarvamDemoTour'
import { JUMP_LABELS } from '../src/jumpnav'

describe('demo tour steps', () => {
  it('has eight non-empty stops with searchable anchors', () => {
    expect(DEMO_TOUR_STEPS).toHaveLength(8)
    for (const s of DEMO_TOUR_STEPS) {
      expect(s.find.trim().length).toBeGreaterThan(0)
      expect(s.title.trim().length).toBeGreaterThan(0)
      expect(s.body.trim().length).toBeGreaterThan(0)
    }
    expect(DEMO_TOUR_STEPS[0].find).toBe('sel:.thead h1')
    expect(DEMO_TOUR_STEPS[2].find).toBe('Boss battle')
    expect(DEMO_TOUR_STEPS.some(s => s.find === 'Mock test')).toBe(true)
    expect(DEMO_TOUR_STEPS.some(s => s.find === 'Study streak')).toBe(true)
  })

  it('navigates forward and closes after the last stop', () => {
    expect(tourStart()).toBe(0)
    expect(tourNext(null, 6)).toBe(0)
    expect(tourNext(0, 6)).toBe(1)
    expect(tourNext(4, 6)).toBe(5)
    expect(tourNext(5, 6)).toBeNull()
    expect(tourNext(5, 3)).toBeNull()
  })

  it('never goes before the first stop', () => {
    expect(tourPrev(null)).toBeNull()
    expect(tourPrev(0)).toBeNull()
    expect(tourPrev(3)).toBe(2)
  })
})

describe('demo tour card', () => {
  it('renders a start button with an accessible name', () => {
    const html = renderToStaticMarkup(<SarvamDemoTour />)
    expect(html).toContain('Demo tour')
    expect(html).toContain('Start 60-second tour')
    expect(html).toContain('aria-label="Start the 60-second demo tour"')
    expect(html).not.toContain('tour-bar')
  })

  it('starts closed, so the desk is untouched until a judge opts in', () => {
    const html = renderToStaticMarkup(<SarvamDemoTour />)
    expect(html).not.toContain('role="dialog"')
  })
})

describe('guided tour autostart on first visit', () => {
  it('opens itself on a first visit (no stored opt-out value)', () => {
    expect(tourAutoStart(null)).toBe(true)
  })

  it('stays closed once the first-visit key exists, and when storage throws (private mode)', () => {
    expect(tourAutoStart('1')).toBe(false)
    expect(tourAutoStart(null, false)).toBe(false)
  })
})

describe('tour end CTA hands off to the mock test', () => {
  it('resolves the Mock test card from the desk jump labels', () => {
    const i = mockCardIndex()
    expect(i).toBeGreaterThan(-1)
    expect(JUMP_LABELS[i]).toBe('Mock test')
  })
})
