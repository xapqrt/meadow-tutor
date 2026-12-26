import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Reader } from '../src/Reader'
import { ChatThread, type Entry } from '../src/Chat'

const chatProps = {
  busy: false, onSend: () => {}, onCancel: () => {}, onOpenSheet: () => {},
  images: [], setImages: () => {}, agentMode: false, setAgentMode: () => {}, docId: 1,
  confidence: null, setConfidence: () => {}, awaiting: false, ctx: {}, onSaved: () => {},
  onAnswer: () => {}, onRepaired: () => {}, header: null,
}

describe('friendly empty states', () => {
  it('Reader shows a note instead of a blank page when the sheet is empty', () => {
    const html = renderToStaticMarkup(<Reader id={1} title="Empty sheet" markdown="" full={false} />)
    expect(html).toContain('still empty')
  })

  it('Reader still renders a real sheet', () => {
    const html = renderToStaticMarkup(<Reader id={1} title="Real" markdown="# Kinematics\n\nHello." full={false} />)
    expect(html).not.toContain('still empty')
    expect(html).toContain('Kinematics')
  })

  it('ChatThread greets when there are no messages yet', () => {
    const html = renderToStaticMarkup(<ChatThread entries={[]} {...chatProps} />)
    expect(html).toContain('Ask me anything about this chapter')
  })

  it('ChatThread drops the greeting once a message exists', () => {
    const entries: Entry[] = [{ key: 'a', kind: 'student', text: 'hi' }]
    const html = renderToStaticMarkup(<ChatThread entries={entries} {...chatProps} />)
    expect(html).not.toContain('Ask me anything about this chapter')
    expect(html).toContain('hi')
  })
})
