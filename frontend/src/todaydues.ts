export type Dues = { flow: number; deck: number }

/** The desk's Review-now flow clears chapter reviews; deck-card dues are a
 *  different quantity (0330 fire): the deck line counts them, the headline
 *  names their share, the button never promises more than it serves. Pure. */
export function flowDues(data: { due_total: number; chapters: { due: number }[] } | null): Dues {
  if (!data) return { flow: 0, deck: 0 }
  const flow = data.chapters.reduce((s, c) => s + c.due, 0)
  return { flow, deck: Math.max(0, data.due_total - flow) }
}
