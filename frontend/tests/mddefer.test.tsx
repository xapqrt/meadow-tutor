import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Md } from '../src/Md'

// The katex chunk is deferred: text without maths must render through the plain path, text with maths
// must route through the lazy math path (rendered here as the Suspense fallback, i.e. the raw source).
describe('Md math deferral', () => {
  it('renders plain text unchanged', () => {
    const html = renderToStaticMarkup(<Md>Newton says hello</Md>)
    expect(html).toContain('Newton says hello')
  })
  it('routes inline maths to the math path', () => {
    const html = renderToStaticMarkup(<Md>{'the mass-energy link is $E = mc^2$ ok'}</Md>)
    expect(html).toContain('$E = mc^2$') // fallback shows the raw formula while katex streams in
  })
  it('routes display maths to the math path', () => {
    const html = renderToStaticMarkup(<Md>{'$$\\frac{1}{2}$$'}</Md>)
    expect(html).toContain('$$')
  })
})
