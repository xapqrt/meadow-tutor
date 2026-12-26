/** Today-desk shortcut pills: the r/n/e keyboard shortcuts, also tappable on touch screens. */
export type TodayShortcut = { key: 'r' | 'n' | 'e'; label: string; enabled: boolean }

export function todayShortcuts(dueTotal: number, examable: number): TodayShortcut[] {
  return [
    { key: 'r', label: 'Review', enabled: dueTotal > 0 },
    { key: 'n', label: 'New note', enabled: true },
    { key: 'e', label: 'Exam', enabled: examable > 0 },
  ]
}
