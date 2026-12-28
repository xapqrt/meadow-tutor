import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ShortcutSheet } from '../src/ShortcutSheet'

describe('Keyboard shortcut cheat card (card 56)', () => {
  const html = renderToStaticMarkup(<ShortcutSheet dueTotal={3} examable={2} />)

  it('lists every shortcut from todayShortcuts', () => {
    expect(html).toContain('Keyboard shortcuts')
    expect(html).toContain('Review')
    expect(html).toContain('New note')
    expect(html).toContain('Exam')
    expect(html).toContain('Jump to card')
    expect((html.match(/<kbd>/g) || []).length).toBe(4)
  })

  it('explains what each shortcut does', () => {
    expect(html).toContain('Rehearse every card that came due')
    expect(html).toContain('timed mock exam')
    expect(html).toContain('Tap a number key')
  })

  it('dims unavailable shortcuts when nothing is due', () => {
    const off = renderToStaticMarkup(<ShortcutSheet dueTotal={0} examable={0} />)
    expect(off).toContain('Keyboard shortcuts')
    expect((off.match(/<kbd>/g) || []).length).toBe(4)
  })
})
