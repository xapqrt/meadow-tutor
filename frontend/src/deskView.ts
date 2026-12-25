// The desk remembers where you left it: last chapter, chat/mistakes view, and the open
// concept card. The URL hash always wins over it (a deep link is an explicit ask).
export type DeskView = { docId: number; view: 'chat' | 'mistakes'; card?: string | null }

const KEY = 'deskView'

export const readDeskView = (): DeskView | null => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DeskView | null
    if (d && typeof d.docId === 'number' && (d.view === 'chat' || d.view === 'mistakes')) return d
  } catch { /* private mode or corrupt save */ }
  return null
}

export const writeDeskView = (v: DeskView | null) => {
  try {
    if (v && typeof v.docId === 'number' && (v.view === 'chat' || v.view === 'mistakes')) localStorage.setItem(KEY, JSON.stringify(v))
    else localStorage.removeItem(KEY)
  } catch { /* private mode */ }
}

export const initialDeskView = (h: { docId: number | null; view: string }): DeskView | null =>
  h.docId == null && h.view === 'home' ? readDeskView() : null

// A restored view pointing at a chapter that no longer exists is stale: drop it.
export const pruneDesk = (desk: DeskView | null, chapterIds: number[]): DeskView | null =>
  desk && chapterIds.includes(desk.docId) ? desk : null
