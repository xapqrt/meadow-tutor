import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_RECENT, readRecentTopics, rememberTopic } from '../src/recentTopics'

const store = new Map<string, string>()
const ls = {
  getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
}
Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true })

beforeEach(() => store.clear())

describe('recent 3D topics', () => {
  it('returns an empty list on a fresh store', () => {
    expect(readRecentTopics()).toEqual([])
  })
  it('round-trips a remembered topic', () => {
    rememberTopic('thermodynamics')
    expect(readRecentTopics()).toEqual(['thermodynamics'])
  })
  it('dedupes case-insensitively and moves the repeat to the front', () => {
    rememberTopic('optics')
    rememberTopic('thermodynamics')
    rememberTopic('Optics')
    expect(readRecentTopics()).toEqual(['Optics', 'thermodynamics'])
  })
  it('caps the list at five, oldest first out', () => {
    for (const t of ['a', 'b', 'c', 'd', 'e', 'f']) rememberTopic(t)
    expect(readRecentTopics()).toEqual(['f', 'e', 'd', 'c', 'b'])
    expect(readRecentTopics().length).toBe(MAX_RECENT)
  })
  it('ignores whitespace-only topics', () => {
    expect(rememberTopic('   ')).toEqual([])
    expect(readRecentTopics()).toEqual([])
  })
  it('ignores corrupt JSON instead of throwing', () => {
    store.set('recentTopics3D', '{not json')
    expect(readRecentTopics()).toEqual([])
  })
  it('drops non-string entries from stored garbage', () => {
    store.set('recentTopics3D', JSON.stringify(['ok', 7, null, '  ', 'also']))
    expect(readRecentTopics()).toEqual(['ok', 'also'])
  })
})

