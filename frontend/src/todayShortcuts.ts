/** Today-desk shortcut pills: the r/n/e keyboard shortcuts plus 1-9 card jump, also tappable on touch screens. */
export type TodayShortcut = { key: 'r' | 'n' | 'e' | '1-9'; label: string; enabled: boolean }

export function todayShortcuts(dueTotal: number, examable: number): TodayShortcut[] {
  return [
    { key: 'r', label: 'Review', enabled: dueTotal > 0 },
    { key: 'n', label: 'New note', enabled: true },
    { key: 'e', label: 'Exam', enabled: examable > 0 },
    { key: '1-9', label: 'Jump to card', enabled: true },
  ]
}

/** Jump-nav tooltip for desk card N (0-indexed): cards 1-9 are reachable by number keys, per the 1-9 shortcut above. */
export function shortcutTitle(cardIndex: number): string | undefined {
  if (cardIndex < 0 || cardIndex > 8) return undefined
  return `Press ${cardIndex + 1} to jump here`
}
