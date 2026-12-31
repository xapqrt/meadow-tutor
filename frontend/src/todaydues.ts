export type Dues = { flow: number; deck: number }

/** The desk's Review-now flow clears chapter reviews; deck-card dues are a
 *  different quantity (0330 fire): the deck line counts them, the headline
 *  names their share, the button never promises more than it serves. Pure. */
export function flowDues(data: { due_total: number; chapters: { due: number }[] } | null): Dues {
  if (!data) return { flow: 0, deck: 0 }
  const flow = data.chapters.reduce((s, c) => s + c.due, 0)
  return { flow, deck: Math.max(0, data.due_total - flow) }
}

/** UP NEXT block headline (0415): counts only what the review flow serves,
 *  the same rule as flowDues (0330); deck-only dues stay visible on Continue. Pure. */
export function upNextTitle(total: number, flow: number, deck: number, next?: { chapter: string; next?: string | null } | null): string {
  if (flow > 0) {
    const tail = next?.next ? ` → ${next.chapter}: ${next.next}` : ""
    return `Clear ${flow} due ${flow === 1 ? "review" : "reviews"}${deck > 0 ? ` (of ${total}, ${deck} on your deck)` : ""}${tail}`
  }
  return `Continue ${next?.chapter ?? ""}${next?.next ? `: ${next.next}` : ""}${deck > 0 ? ` · ${deck} deck reviews due` : ""}`
}

/** UP NEXT deck entry (0515): deck dues on the desk get one actionable tap
 *  into the deck review surface (Flashcards card); null when none are due. Pure. */
export function deckReviewCta(deck: number): string | null {
  if (deck <= 0) return null
  return `Review ${deck} deck ${deck === 1 ? "card" : "cards"}`
}

/** Jump-nav Flashcards chip due badge (1600 fire): the chip strip flags
 *  flashcards due today without opening the deck. Pure. */
export function chipDueFlag(label: string | undefined, deckDue: number): number | null {
  if (label !== "Flashcards" || !(deckDue > 0)) return null
  return deckDue
}
