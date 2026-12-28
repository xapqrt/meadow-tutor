import { describe, expect, it } from 'vitest'
import { todayShortcuts } from '../src/todayShortcuts'

describe('today shortcut pills', () => {
  it('lists r, n, e and the 1-9 jump pill in order', () => {
    expect(todayShortcuts(3, 2).map((s) => s.key)).toEqual(['r', 'n', 'e', '1-9'])
    expect(s_find('1-9', todayShortcuts(0, 0))?.enabled).toBe(true)
  })
  it('disables review when nothing is due and exam when the bank is empty', () => {
    const s = todayShortcuts(0, 0)
    expect(s.find((x) => x.key === 'r')?.enabled).toBe(false)
    expect(s.find((x) => x.key === 'e')?.enabled).toBe(false)
    expect(s.find((x) => x.key === 'n')?.enabled).toBe(true)
  })
  it('enables all three when due work and a bank exist', () => {
    expect(todayShortcuts(1, 1).every((x) => x.enabled)).toBe(true)
  })
})

function s_find(key: string, list: ReturnType<typeof todayShortcuts>) {
  return list.find((x) => x.key === key)
}
