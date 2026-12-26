import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { CardSkeleton } from '../src/CardSkeleton'

describe('sarvam card skeleton', () => {
  it('renders a shimmer placeholder with three lines', () => {
    const html = renderToStaticMarkup(<CardSkeleton />)
    expect(html).toContain('cardskel')
    expect((html.match(/cardskel-line/g) || []).length).toBe(3)
    expect(html).toContain('aria-hidden')
  })

  it('Today uses it as the Suspense fallback for the Sarvam cards', () => {
    const src = readFileSync(new URL('../src/Today.tsx', import.meta.url), 'utf8')
    expect(src).toContain('fallback={<CardSkeleton />}')
    expect(src).not.toContain('fallback={null}')
  })

  it('the stylesheet ships the shimmer and honors reduced motion', () => {
    const css = readFileSync(new URL('../src/App.css', import.meta.url), 'utf8')
    expect(css).toContain('@keyframes cardskel')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
  })
})
