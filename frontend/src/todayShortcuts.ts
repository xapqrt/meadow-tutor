/** Today-desk shortcut pills: the r/n/e keyboard shortcuts plus 1-9 card jump, also tappable on touch screens. */
export type TodayShortcut = { key: 'r' | 'n' | 'e' | '1-9'; label: string; help: string; enabled: boolean }

export function todayShortcuts(dueTotal: number, examable: number): TodayShortcut[] {
  return [
    { key: 'r', label: 'Review', help: 'Rehearse every card that came due', enabled: dueTotal > 0 },
    { key: 'n', label: 'New note', help: 'Open the editor and start a new note', enabled: true },
    { key: 'e', label: 'Exam', help: 'Run a timed mock exam across your deck', enabled: examable > 0 },
    { key: '1-9', label: 'Jump to card', help: 'Tap a number key to land on desk card 1 to 9', enabled: true },
  ]
}

/** Jump-nav tooltip for desk card N (0-indexed): cards 1-9 are reachable by number keys, per the 1-9 shortcut above. */
export function shortcutTitle(cardIndex: number): string | undefined {
  if (cardIndex < 0 || cardIndex > 8) return undefined
  return `Press ${cardIndex + 1} to jump here`
}
