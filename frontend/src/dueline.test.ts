import { describe, expect, it } from 'vitest'
import { T } from './copy'
import { deckReviewCta, flowDues, upNextTitle } from './todaydues'

describe('dueLine deck split', () => {
  it('names the deck share when the review flow cannot clear it all', () => {
    expect(T.dueLine(9, 6)).toBe('9 ideas due for review (6 on your deck)')
  })
  it('stays plain when everything due is in the review flow', () => {
    expect(T.dueLine(3)).toBe('3 ideas due for review')
    expect(T.dueLine(3, 0)).toBe('3 ideas due for review')
  })
  it('says all-on-deck when the review flow has nothing', () => {
    expect(T.dueLine(6, 6)).toBe('6 ideas due for review (all on your deck)')
  })
  it('keeps the empty line', () => {
    expect(T.dueLine(0)).toBe('Nothing due for review · add a PDF or ask for a quiz to get going')
  })
})

describe('flowDues', () => {
  it('splits chapter dues from deck dues', () => {
    expect(flowDues({ due_total: 9, chapters: [{ due: 3 }, { due: 0 }] })).toEqual({ flow: 3, deck: 6 })
  })
  it('never goes negative and handles null', () => {
    expect(flowDues({ due_total: 2, chapters: [{ due: 5 }] })).toEqual({ flow: 5, deck: 0 })
    expect(flowDues(null)).toEqual({ flow: 0, deck: 0 })
  })
})

describe('upNextTitle scoping', () => {
  it('counts only what the review flow serves and names the deck share', () => {
    expect(upNextTitle(9, 3, 6, { chapter: 'Physics', next: 'Optics' })).toBe('Clear 3 due reviews (of 9, 6 on your deck) → Physics: Optics')
    expect(upNextTitle(3, 3, 0, { chapter: 'Physics', next: 'Optics' })).toBe('Clear 3 due reviews → Physics: Optics')
    expect(upNextTitle(6, 0, 6, { chapter: 'Optics', next: 'Lenses' })).toBe('Continue Optics: Lenses · 6 deck reviews due')
    expect(upNextTitle(0, 0, 0, { chapter: 'Optics', next: null })).toBe('Continue Optics')
  })
})

describe('deckReviewCta', () => {
  it('is null when the deck has no dues', () => {
    expect(deckReviewCta(0)).toBeNull()
    expect(deckReviewCta(-1)).toBeNull()
  })
  it('names one card', () => {
    expect(deckReviewCta(1)).toBe('Review 1 deck card')
  })
  it('names several', () => {
    expect(deckReviewCta(4)).toBe('Review 4 deck cards')
  })
})
