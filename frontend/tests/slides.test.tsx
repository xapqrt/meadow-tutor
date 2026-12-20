import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LessonSlidesBar, PastSlideHeader } from '../src/LessonSlides'
import {
  LIVE_SLIDE_CURSOR,
  buildSlides,
  clampSlideIndex,
  extractSlideTitle,
  goNextSlide,
  goPrevSlide,
  goToSlide,
  isSlideNavShortcut,
  resolveSlideView,
  type SlideEntryInput,
} from '../src/slides'

const SAMPLE_ENTRIES: SlideEntryInput[] = [
  { key: 'n0', kind: 'note', text: 'Monday' },
  { key: 's0', kind: 'student', text: '__start__' },
  {
    key: 't1',
    kind: 'teacher',
    msgId: 10,
    text: '## Equilibrium basics\n\nForward and reverse rates match.\n```meta\n{"concept":"Chemical equilibrium"}\n```',
  },
  { key: 's1', kind: 'student', text: 'What happens if I squeeze the volume?' },
  { key: 'n1', kind: 'note', text: 'Check diagram' },
  {
    key: 't2',
    kind: 'teacher',
    msgId: 11,
    text: '[focus:eq1]\n## Pressure shift\n\nMore moles move to fewer moles.',
  },
  {
    key: 't3',
    kind: 'teacher',
    msgId: 12,
    text: 'Consider $K_p = 0.24$ atm at equilibrium. It depends only on temperature!',
  },
]

describe('extractSlideTitle', () => {
  it('prefers meta.concept over heading and first sentence', () => {
    const md = '# Ignored heading\nSome body.\n```meta\n{"concept":"Le Chatelier\'s principle"}\n```'
    expect(extractSlideTitle(md)).toBe("Le Chatelier's principle")
  })

  it('uses the first heading outside fenced blocks when meta has no concept', () => {
    const md = '```md\n# Code heading\n```\n[focus:x]\n## **Reaction quotient** $Q$\nBody sentence.'
    expect(extractSlideTitle(md)).toBe('Reaction quotient Q')
  })

  it('falls back to the first sentence without breaking decimals and trims cleanly', () => {
    expect(extractSlideTitle('Use 0.24 atm as the starting pressure. Then double it.')).toBe(
      'Use 0.24 atm as the starting pressure.',
    )
    const long = 'This is a deliberately long opening sentence about reversible reactions and equilibrium constants that keeps going far beyond sixty characters.'
    const title = extractSlideTitle(long)
    expect(title.length).toBeLessThanOrEqual(60)
    expect(title.endsWith('…')).toBe(true)
  })
})

describe('buildSlides', () => {
  it('builds one slide per non-empty teacher turn with paired prompt and timestamps', () => {
    const slides = buildSlides(
      [
        ...SAMPLE_ENTRIES,
        { key: 'empty', kind: 'teacher', text: '   ', live: false },
      ],
      { 10: 1700000100, 11: 1700000200 },
    )
    expect(slides).toHaveLength(3)
    expect(slides[0].title).toBe('Chemical equilibrium')
    expect(slides[0].concept).toBe('Chemical equilibrium')
    expect(slides[0].studentPrompt).toBeNull() // __start__ ignored
    expect(slides[0].ts).toBe(1700000100)
    expect(slides[0].isLatest).toBe(false)

    expect(slides[1].title).toBe('Pressure shift')
    expect(slides[1].studentPrompt).toBe('What happens if I squeeze the volume?')
    expect(slides[1].cleanMarkdown).not.toContain('[focus:eq1]')
    expect(slides[1].ts).toBe(1700000200)

    expect(slides[2].title).toBe('Consider K_p = 0.24 atm at equilibrium.')
    expect(slides[2].studentPrompt).toBeNull()
    expect(slides[2].isLatest).toBe(true)
  })
})

describe('slide navigation and new-slide badge', () => {
  it('clamps indices safely', () => {
    expect(clampSlideIndex(-4, 5)).toBe(0)
    expect(clampSlideIndex(99, 5)).toBe(4)
    expect(clampSlideIndex(2, 5)).toBe(2)
    expect(clampSlideIndex(0, 0)).toBe(-1)
  })

  it('pages backward, forward, and returns to live past the last slide', () => {
    const slides = buildSlides(SAMPLE_ENTRIES)
    expect(resolveSlideView(slides, LIVE_SLIDE_CURSOR).activeIndex).toBe(2)
    expect(resolveSlideView(slides, LIVE_SLIDE_CURSOR).isBrowsingPast).toBe(false)

    const c1 = goPrevSlide(slides, LIVE_SLIDE_CURSOR)
    expect(resolveSlideView(slides, c1).activeIndex).toBe(1)
    expect(resolveSlideView(slides, c1).isBrowsingPast).toBe(true)

    const c2 = goPrevSlide(slides, c1)
    expect(resolveSlideView(slides, c2).activeIndex).toBe(0)

    const clamped = goPrevSlide(slides, c2)
    expect(resolveSlideView(slides, clamped).activeIndex).toBe(0)

    const back1 = goNextSlide(slides, c2)
    expect(resolveSlideView(slides, back1).activeIndex).toBe(1)
    expect(resolveSlideView(slides, back1).isBrowsingPast).toBe(true)

    const backToLive = goNextSlide(slides, back1)
    expect(backToLive.viewingSlideId).toBeNull()
    expect(resolveSlideView(slides, backToLive).activeIndex).toBe(2)
    expect(resolveSlideView(slides, backToLive).isBrowsingPast).toBe(false)
  })

  it('stays pinned to the same slide across message reloads and flags new slides instead of yanking', () => {
    const slides = buildSlides(SAMPLE_ENTRIES)
    const browsing = goToSlide(slides, 0, LIVE_SLIDE_CURSOR)

    // Simulate reloadMessages assigning brand new entry keys while keeping msgId, plus 2 new teacher turns.
    const reloadedEntries: SlideEntryInput[] = [
      { key: 'newA', kind: 'teacher', msgId: 10, text: SAMPLE_ENTRIES[2].text },
      { key: 'newB', kind: 'teacher', msgId: 11, text: SAMPLE_ENTRIES[5].text },
      { key: 'newC', kind: 'teacher', msgId: 12, text: SAMPLE_ENTRIES[6].text },
      { key: 'newD', kind: 'teacher', msgId: 13, text: '## Catalysts\n\nLowers activation energy.' },
      { key: 'newE', kind: 'teacher', msgId: 14, text: '## Temperature\n\nChanges K.' },
    ]
    const updatedSlides = buildSlides(reloadedEntries)
    const view = resolveSlideView(updatedSlides, browsing)
    expect(view.activeIndex).toBe(0)
    expect(view.activeSlide?.msgId).toBe(10)
    expect(view.isBrowsingPast).toBe(true)
    expect(view.hasNewSlide).toBe(true)
    expect(view.newSlideCount).toBe(2)
  })
})

describe('isSlideNavShortcut', () => {
  const body = { tagName: 'DIV', isContentEditable: false, closest: () => null } as unknown as EventTarget
  const input = { tagName: 'INPUT', isContentEditable: false, closest: () => null } as unknown as EventTarget
  const slider = { tagName: 'BUTTON', isContentEditable: false, closest: (sel: string) => (sel.includes('slider') ? {} : null) } as unknown as EventTarget

  it('handles plain arrow keys only outside inputs and sliders', () => {
    expect(isSlideNavShortcut({ key: 'ArrowLeft', target: body })).toBe('prev')
    expect(isSlideNavShortcut({ key: 'ArrowRight', target: body })).toBe('next')
    expect(isSlideNavShortcut({ key: 'ArrowLeft', metaKey: true, target: body })).toBeNull()
    expect(isSlideNavShortcut({ key: 'ArrowLeft', target: input })).toBeNull()
    expect(isSlideNavShortcut({ key: 'ArrowRight', target: slider })).toBeNull()
  })
})

describe('LessonSlides rendering', () => {
  it('renders counter, arrows, New slide badge, Back to live, overview strip, and past slide header', () => {
    const slides = buildSlides(SAMPLE_ENTRIES)
    const barHtml = renderToStaticMarkup(
      <LessonSlidesBar
        slides={slides}
        activeIndex={1}
        isBrowsingPast
        newSlideCount={1}
        overviewOpen
        onPrev={() => {}}
        onNext={() => {}}
        onJump={() => {}}
        onBackToLive={() => {}}
        onToggleOverview={() => {}}
      />,
    )
    expect(barHtml).toContain('Slide 2 of 3')
    expect(barHtml).toContain('data-testid="slide-prev"')
    expect(barHtml).toContain('data-testid="slide-next"')
    expect(barHtml).toContain('New slide')
    expect(barHtml).toContain('Back to live')
    expect(barHtml).toContain('data-testid="slide-overview-strip"')
    expect(barHtml).toContain('Chemical equilibrium')

    const headHtml = renderToStaticMarkup(<PastSlideHeader slide={slides[1]} total={slides.length} />)
    expect(headHtml).toContain('Slide 2 · Pressure shift')
    expect(headHtml).toContain('What happens if I squeeze the volume?')
    expect(headHtml).toContain('Past slide · 2/3')
  })
})
