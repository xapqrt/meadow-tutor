/** Desk jump-nav: one chip per desk card; clicking a chip scrolls to that card (1415 fire). */
export const JUMP_LABELS: string[] = [
  "Streak",
  "Confused topics",
  "Boss battle",
  "Tour",
  "Photo quiz",
  "Ladder",
  "Brain dump",
  "Formulas",
  "Mistake replay",
  "Flashcards",
  "Myth check",
  "Speed round",
  "Focus timer",
  "Session plan",
  "Review",
  "Start here",
  "Deck stats",
  "Readiness",
  "Export",
  "Grade mix",
  "Import",
  "Deck browser",
  "Card history",
  "Topic mastery",
  "Review clock",
  "What if",
  "Level up",
  "Due forecast",
  "Topic accuracy",
  "Trouble",
  "Retention",
  "Drill",
  "Mock test",
  "Voice answer",
  "Mastery",
  "Quiz mix",
  "Mistake types",
  "Run rate",
  "Plan",
  "Load balance",
  "Weekly digest",
  "Session log",
  "Pace",
  "Next up",
  "Cheat sheet",
  "Panic mode",
  "Teach back",
  "Heatmap",
  "Exam",
  "Audio",
  "Audio cards",
  "ELI5",
  "Product map",
  "Doubt",
  "Mistake diary",
  "Question bank",
  "Grade",
  "Topic 3D",
  "Video lesson",
  "Topic tree",
]

export function jumpId(i: number): string {
  return `card-${i}`
}

export function jumpTo(i: number): void {
  document.getElementById(jumpId(i))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** The card to light up: the last card whose top sits above the viewport midline. */
export function activeCardIndex(tops: number[], mid: number): number {
  let active = 0
  for (let i = 0; i < tops.length; i++) {
    if (tops[i] <= mid) active = i
    else break
  }
  return active
}
