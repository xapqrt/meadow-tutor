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
