import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CardSlot, SlotErrorCard, slotErrorCopy } from '../src/CardSlot'

describe('CardSlot', () => {
  it('maps a thrown error into error state', () => {
    const err = new Error('Failed to fetch dynamically imported module: card')
    const s = (CardSlot as unknown as { getDerivedStateFromError(e: Error): { error: Error; attempt: number } }).getDerivedStateFromError(err)
    expect(s.error).toBe(err)
    expect(s.attempt).toBe(0)
  })

  it('error copy keeps the browser hint', () => {
    expect(slotErrorCopy('Failed to fetch dynamically imported module')).toContain('Failed to fetch dynamically imported module')
  })

  it('renders a friendly error card with a Retry button', () => {
    const html = renderToStaticMarkup(<SlotErrorCard message="boom" onRetry={() => {}} />)
    expect(html).toContain('failed to load')
    expect(html).toContain('Retry')
    expect(html).toContain('boom')
  })

  it('renders children when nothing failed', () => {
    const html = renderToStaticMarkup(
      <CardSlot>
        <p>fine</p>
      </CardSlot>,
    )
    expect(html).toContain('fine')
  })
})
