/**
 * Every piece of UI text lives here, in one voice. Examples are built from the student's real data (their next
 * idea, their chapter, their CTS sheets) instead of naming a chapter in the code.
 */

/** Subjects and their colour (a CSS variable defined in index.css, so themes can change it). */
export const SUBJECTS: Record<string, string> = { Maths: 'var(--subj-maths)', Physics: 'var(--subj-physics)', Chemistry: 'var(--subj-chem)' }
const EXTRA = ['#7a5c8e', '#2e6b5e', '#b0553a', '#4a6fa5', '#8a7a2e', '#5b6b2f', '#a04a6f']
/** The three JEE subjects have theme colours; any other subject (AI, OS, ...) gets a stable colour of its own. */
export const subjectColor = (s: string | null | undefined) => {
  if (!s) return 'var(--line-strong)'
  if (SUBJECTS[s]) return SUBJECTS[s]
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return EXTRA[h % EXTRA.length]
}

export type Ctx = { chapter?: string | null; next?: string | null; cts?: string | null; concept?: string | null }

export const T = {
  desk: 'Study desk',
  hello: () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' },
  loadingDesk: 'Loading your desk…',
  dueLine: (n: number, deckDue?: number) => {
    const base = n ? `${n} idea${n > 1 ? 's' : ''} due for review` : 'Nothing due for review · add a PDF or ask for a quiz to get going'
    if (n && deckDue && deckDue > 0) return deckDue < n ? `${base} (${deckDue} on your deck)` : `${base} (all on your deck)`
    return base
  },
  reviewNow: (n: number) => `Review now · ${n}`,
  exportDeck: 'Export to Anki',
  pickChapter: 'Your chapters',
  newChapter: 'New chapter',
  newChapterHint: 'Drop a module, CTS or solutions PDF. It is sorted by subject and chapter for you.',

  // chat
  composer: (busy: boolean) => (busy ? 'Your teacher is writing…' : 'Answer, ask a doubt, or say how you want it explained'),
  agentPlaceholder: (c: Ctx) => `Give the agent a job, e.g. “full notes for ${c.chapter ?? 'this chapter'} with worked examples and every CTS question solved”`,
  agentQuick: (c: Ctx) => [
    `Full notes for ${c.chapter ?? 'this chapter'} with worked examples`,
    c.cts ? `Solve every question in ${c.cts} step by step` : 'Solve every CTS question step by step',
    'One-page formula sheet with traps',
    'Practice set on my weak spots',
  ],
  quick: (c: Ctx & { bank: number }) => [
    'Explain it simpler',
    'Give me a harder one',
    ...(c.bank ? ['Show a CTS question I am ready for'] : []),
    c.concept ? `Quiz me on ${c.concept}` : 'Quiz me on this',
  ],
  sureLabel: 'How sure are you?',
  sure: { sure: 'Sure', unsure: 'Fairly sure', guess: 'Guessing' } as Record<string, string>,
  // bets: honest confidence pays (sure only beats fairly sure above ~60% right); guessing is JEE marking
  bets: { sure: [8, -6], unsure: [6, -3], guess: [4, -1] } as Record<string, [number, number]>,
  betLabel: 'Bet:',
  actions: {
    simpler: 'Simpler', deeper: 'Deeper', example: 'Another example', flashcard: 'Make a flashcard', notes: 'Save to notes',
    simplerAsk: (q: string) => `Explain this part more simply, with an everyday picture: “${q}”`,
    deeperAsk: (q: string) => `Go one level deeper on this, why does it work? “${q}”`,
    exampleAsk: (q: string) => `Give me a different worked example of this, then let me try one: “${q}”`,
  },
  explainThis: 'Explain this',
  askInChat: 'Ask in the lesson',

  // notebook
  mapBuilding: 'Reading the module and mapping every concept.',
  coveredEmpty: 'Ideas you learn collect here. Tap one to jump back to that moment.',
  docsEmpty: 'Nothing here yet. Make one now:',
  reviewLine: (n: number) => (n ? `${n} idea${n > 1 ? 's are' : ' is'} due. Open Review on the desk, or keep studying and your teacher weaves them in.` : 'Nothing due. Every idea you learn comes back here on a spaced schedule.'),
  mistakesIntro: 'Every wrong answer, tagged by why it went wrong. Review brings these ideas back before you forget them.',
  sourcesFoot: (reading: number) => (reading ? `Reading ${reading} source${reading > 1 ? 's' : ''}. Your teacher uses each page as soon as it is read.` : 'Your teacher searches every ticked source each time you talk.'),

  // goal + planner
  goalPrompt: 'Say what you want done today and it becomes targets with the time left.',
  goalExample: (c: Ctx) => (c.next ? `e.g. learn ${c.next} and do 10 CTS questions` : c.chapter ? `e.g. 2 concepts of ${c.chapter} and 10 CTS questions` : 'e.g. 2 new concepts and 10 practice questions'),
  planTitle: 'Plan a session',
  planHint: 'How long do you have?',

  // settings
  speedHint: 'Fast starts replying in a few seconds (about 12 s right after the app wakes up); Deep thinks harder but is slower.',
  resizeHint: 'Drag the edge of any side pane to resize it.',

  // interactive teacher explanation tools & desk polish
  upNextLabel: 'Up next · 25 min focus block',
  startNow: 'Start now',
  openChapter: 'Open chapter',
  tools: {
    anatomy: 'Equation anatomy',
    morph: 'Step-by-step derivation',
    scrubber: 'Linked visual & equation',
    stage: 'Synced motion & energy',
    compare: 'Side-by-side comparison',
    tour3d: '3D view tour',
    chalk: 'Layered chalkboard',
    prev: 'Back',
    next: 'Next step',
    nextLayer: 'Next layer',
    replay: 'Replay',
    play: 'Play',
    pause: 'Pause',
    horizontal: 'Horizontal component',
    vertical: 'Vertical component',
    rangeHeight: 'Trajectory readout',
    motionPath: 'Physical path',
    oscillator: 'Oscillation',
    energySplit: 'Live energy split',
    limit: 'Extreme-case limit check',
    tree: 'Which method to use',
    field: 'Live 2D field explorer',
    fieldHint: 'Click or drag anywhere on the field to move the green test charge.',
    proof: 'Zoomable proof',
    depthIntuition: '1-line intuition',
    depthSketch: '3-step sketch',
    depthRigorous: 'Full proof',
    reset: 'Start over',
  },
  themes: {
    heading: 'Appearance',
    meadow: 'Theme: Meadow Paper (Light)',
    dark: 'Theme: Midnight Botanical (Dark)',
    playful: 'Theme: Playful',
  },
}
