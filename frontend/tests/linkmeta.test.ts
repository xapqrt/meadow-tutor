import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')

describe('link meta', () => {
  it('carries title, description, social and theme meta', () => {
    expect(html).toContain('<title>Meadow Tutor</title>')
    expect(html).toContain('name="description"')
    expect(html).toContain('name="theme-color"')
    expect(html).toContain('property="og:title"')
    expect(html).toContain('property="og:description"')
    expect(html).toContain('property="og:image"')
    expect(html).toContain('name="twitter:card"')
    expect(html).toContain('rel="icon"')
  })
  it('og image ships as a real file reference', () => {
    expect(html).toContain('/og.png')
  })
})
