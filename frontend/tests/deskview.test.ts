import { beforeEach, describe, expect, it } from 'vitest'
import { initialDeskView, pruneDesk, readDeskView, writeDeskView, type DeskView } from '../src/deskView'

const store = new Map<string, string>()
const ls = {
  getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
}
Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true })

const desk: DeskView = { docId: 7, view: 'chat', card: 'Newton laws' }

beforeEach(() => store.clear())

describe('desk view persistence', () => {
  it('round-trips the saved chapter, view and open card', () => {
    writeDeskView(desk)
    expect(readDeskView()).toEqual(desk)
  })

  it('clears when you leave the desk', () => {
    writeDeskView(desk)
    writeDeskView(null)
    expect(readDeskView()).toBeNull()
    expect(store.has('deskView')).toBe(false)
  })

  it('rejects corrupt or malformed saves instead of crashing', () => {
    store.set('deskView', '{not json')
    expect(readDeskView()).toBeNull()
    store.set('deskView', JSON.stringify({ docId: 'x', view: 'chat' }))
    expect(readDeskView()).toBeNull()
    store.set('deskView', JSON.stringify({ docId: 3, view: 'exam' }))
    expect(readDeskView()).toBeNull()
  })

  it('restores only from a bare reload, never over a deep link', () => {
    writeDeskView(desk)
    expect(initialDeskView({ docId: null, view: 'home' })).toEqual(desk)
    expect(initialDeskView({ docId: 7, view: 'chat' })).toBeNull()
    expect(initialDeskView({ docId: null, view: 'review' })).toBeNull()
  })

  it('drops a saved view whose chapter is gone', () => {
    expect(pruneDesk(desk, [7, 9])).toEqual(desk)
    expect(pruneDesk(desk, [9])).toBeNull()
    expect(pruneDesk(null, [7])).toBeNull()
  })
})
