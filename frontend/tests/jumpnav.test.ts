import { describe, expect, it } from 'vitest'
import { JUMP_LABELS, jumpId } from '../src/jumpnav'

describe('desk jump-nav', () => {
  it('labels every desk card chip, none empty or duplicated', () => {
    expect(JUMP_LABELS.length).toBe(60)
    expect(JUMP_LABELS.every((l) => l.trim().length > 0)).toBe(true)
    expect(new Set(JUMP_LABELS).size).toBe(JUMP_LABELS.length)
  })
  it('builds stable anchor ids', () => {
    expect(jumpId(0)).toBe('card-0')
    expect(jumpId(JUMP_LABELS.length - 1)).toBe('card-' + (JUMP_LABELS.length - 1))
  })
})
