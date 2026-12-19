import type { Block, Chapter, Doc, Goal, Lesson, MistakeList, Msg, Notebook, Practice, Sheet } from './types'

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = (await res.json()).detail ?? msg
    } catch {
      /* keep status text */
    }
    throw new Error(msg)
  }
  return res.json()
}

const post = (url: string, body?: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })

export type ReviewCard = { done: true; remaining: number } | { done: false; id: number; doc_id: number; chapter: string; concept: string | null; idea: string | null; question: string; hint: string; remaining: number }
export type ReviewResult = { correct: boolean; feedback: string; answer: string; solution: string; rating: 'again' | 'hard' | 'good' | 'easy'; days: number | null; remaining: number; verified: boolean | null; idea: { name: string; statement: string } | null }

export type Plant = { id: number; name: string; concept: string; status: 'todo' | 'taught' | 'checked'; health: number | null; due: boolean }
export type Insights = {
  garden: { id: number; subject: string | null; chapter: string; plants: Plant[] }[]
  calibration: { by: Record<string, { n: number; right: number; rate: number }>; total: number; advice: string | null }
  patterns: { patterns: { name: string; why: string; fix: string; doc_id: number; drill: string }[] } | null
  letter: { week: string; text: string } | null
}
export type SessionPlan = { minutes: number; spare: number; steps: { kind: 'review' | 'learn' | 'cts'; minutes: number; text: string; doc_id?: number; ask?: string }[] }
export type SearchHit = { msg_id: number; doc_id: number; chapter: string; role: string; ts: number; snippet: string }
export type NowLearning = { concept: string; phase: string; taught: number; total: number; idea: { name: string; statement: string; status: string } | null }

export interface ChatResult {
  text: string
  graded: boolean
  correct?: boolean
  error_tag?: string
  mastery: number | null
  advance: boolean
  action?: 'none' | 'teach' | 'reteach' | 'publish_sheet'
  lesson?: Lesson
  teach_from_page?: number
  sheet?: { id: number; title: string }
}

export type TeachEvent =
  | { t: 'delta'; text: string }
  | { t: 'meta'; meta: Record<string, unknown>; msg_id: number }
  | { t: 'cts'; practice: Practice }
  | { t: 'sheet'; id: number; title: string }
  | { t: 'note'; text: string }
  | { t: 'error'; text: string }
  | { t: 'status'; id: string; text: string; done: boolean; detail: string }
  | { t: 'done' }

/** Stream one teacher turn; calls onEvent for every event as it arrives. */
export async function teachStream(docId: number, message: string, onEvent: (e: TeachEvent) => void, signal?: AbortSignal, images?: unknown[], confidence?: string | null) {
  const res = await fetch(`/api/teach/${docId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, images: images?.length ? images : undefined, confidence: confidence ?? undefined }), signal })
  if (!res.ok || !res.body) throw new Error(res.statusText)
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line) onEvent(JSON.parse(line))
    }
  }
}

export interface Source { id: number; name: string; kind: string; pages: number; enabled: boolean; ocr: { total: number; done: number; running: boolean; upgrade: number; choice: 'yes' | 'no' | null } }

export type TeacherCfg = { speed: string; length: string; tone: string; language: string; level: string; questions: string; emoji: boolean }

export type Job = { id: number; doc_id: number; task: string; status: string; steps: { text: string; done: boolean }[]; sheet_id: number | null; error: string | null }

export const api = {
  agent: (docId: number, task: string) => post(`/api/agent/${docId}`, { task }).then((r) => j<Job>(r)),
  job: (id: number) => fetch(`/api/job/${id}`).then((r) => j<Job>(r)),
  jobs: (docId: number) => fetch(`/api/jobs/${docId}`).then((r) => j<Job[]>(r)),
  reviewNext: (last_doc: number | null, skip: number[]) => post('/api/review/next', { last_doc, skip }).then((r) => j<ReviewCard>(r)),
  reviewAnswer: (id: number, b: { answer: string; hinted: boolean; seconds: number; gave_up: boolean; confidence?: string | null }) =>
    post(`/api/review/${id}/answer`, b).then((r) => j<ReviewResult>(r)),
  insights: () => fetch('/api/insights').then((r) => j<Insights>(r)),
  dismissLetter: () => post('/api/letter/dismiss').then((r) => j<{ ok: boolean }>(r)),
  plan: (minutes: number) => fetch(`/api/plan?minutes=${minutes}`).then((r) => j<SessionPlan>(r)),
  search: (q: string) => fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => j<SearchHit[]>(r)),
  now: (id: number) => fetch(`/api/doc/${id}/now`).then((r) => j<NowLearning | null>(r)),
  flashcard: (id: number, text: string) => post(`/api/doc/${id}/flashcard`, { text }).then((r) => j<{ id: number }>(r)),
  saveNote: (id: number, text: string) => post(`/api/doc/${id}/notes`, { text }).then((r) => j<{ id: number }>(r)),
  points: (id: number, source: string, delta: number, note: string) => post(`/api/doc/${id}/points`, { source, delta, note }).then((r) => j<{ ok: boolean }>(r)),
  repairMsg: (id: number, errors: string[]) => post(`/api/msg/${id}/repair`, { errors }).then((r) => j<{ text: string; repaired: boolean }>(r)),
  check: (id: number, text: string) => post(`/api/doc/${id}/check`, { text }).then((r) => j<{ verdict: 'right' | 'wrong' | 'nomatch' | 'unsure' | 'none'; key?: string }>(r)),
  explain: (id: number, text: string, context: string) => post(`/api/doc/${id}/explain`, { text, context }).then((r) => j<{ text: string }>(r)),
  today: () => fetch('/api/today').then((r) => j<import('./Today').TodayData>(r)),
  makeExam: (doc_ids: number[], n = 10, minutes = 20) => post('/api/exam', { doc_ids, n, minutes }).then((r) => j<{ id: number; minutes: number; questions: never[]; error?: string }>(r)),
  submitExam: (id: number, answers: Record<string, string>, times: Record<string, number>) => post(`/api/exam/${id}/submit`, { answers, times }).then((r) => j<never>(r)),
  map: (id: number) => fetch(`/api/doc/${id}/map`).then((r) => j<{ concepts: { id: number; idx: number; name: string; page_from: number; page_to: number; status: string; phase: string; weight: string; mastery: number | null; questions: number; traps: string[] }[]; building: string[]; bank: number; misconceptions: { name: string; count: number }[]; agent: { task: string; step: string } | null }>(r)),
  ledger: (id: number) => fetch(`/api/doc/${id}/ledger`).then((r) => j<Ledger>(r)),
  studio: (id: number, kind: string, request = '') => post(`/api/studio/${id}`, { kind, request }).then((r) => j<{ id: number; title: string; kind: string }>(r)),
  stats: () => fetch('/api/stats').then((r) => j<{ streak: number; today: number }>(r)),
  getCfg: () => fetch('/api/settings').then((r) => j<TeacherCfg>(r)),
  putCfg: (c: Partial<TeacherCfg>) => fetch('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) }).then((r) => j<TeacherCfg>(r)),
  sources: (id: number) => fetch(`/api/doc/${id}/sources`).then((r) => j<Source[]>(r)),
  guess: (names: string[]) => fetch(`/api/guess?names=${encodeURIComponent(names.join('|'))}`).then((r) => j<{ subject: string | null; chapter: string | null }>(r)),
  moveDoc: (id: number, chapter: string, subject?: string, goal?: string) => post(`/api/doc/${id}/move`, { chapter, subject, goal }).then((r) => j<{ id: number; chapter: string }>(r)),
  /** OCR heats the Mac: it runs only after the student says yes, and stops when they say stop. */
  ocr: (id: number, yes: boolean) => post(`/api/doc/${id}/ocr${yes ? '' : '/stop'}`, {}).then((r) => j<Source['ocr']>(r)),
  toggleSource: (id: number, enabled: boolean) =>
    fetch(`/api/doc/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled }) }).then((r) => j<{ ok: boolean }>(r)),
  covered: (id: number) => fetch(`/api/doc/${id}/covered`).then((r) => j<{ topics: { concept: string; ts: number; msg_id: number; summary: string; mastery: number | null }[]; due: number }>(r)),
  bootstrap: (id: number) => fetch(`/api/doc/${id}/bootstrap`).then((r) => j<{
    covered: { topics: { concept: string; ts: number; msg_id: number; summary: string; mastery: number | null }[]; due: number }
    map: { concepts: { id: number; idx: number; name: string; page_from: number; page_to: number; status: string; phase: string; weight: string; mastery: number | null; questions: number; traps: string[] }[]; building: string[]; bank: number; misconceptions: { name: string; count: number }[]; agent: { task: string; step: string } | null }
    ledger: Ledger
    notebook: Notebook
    sources: Source[]
    now: NowLearning | null
  }>(r)),
  library: () => fetch('/api/library').then((r) => j<Doc[]>(r)),
  chapters: () => fetch('/api/chapters').then((r) => j<Chapter[]>(r)),
  upload: (file: File, kind?: string, chapter?: string, subject?: string, goal?: string) => {
    const f = new FormData()
    f.append('file', file)
    if (kind) f.append('kind', kind)
    if (chapter) f.append('chapter', chapter)
    if (subject) f.append('subject', subject)
    if (goal) f.append('goal', goal)
    return fetch('/api/library/upload', { method: 'POST', body: f }).then((r) => j<{ id: number; chapter?: string; subject?: string; duplicate?: boolean }>(r))
  },
  lesson: (doc_id: number, start_page: number, count = 4) =>
    post('/api/lesson', { doc_id, start_page, count }).then((r) => j<Lesson>(r)),
  reteach: (id: number) => post(`/api/lesson/${id}/reteach`).then((r) => j<Lesson>(r)),
  getLesson: (id: number) => fetch(`/api/lesson/${id}`).then((r) => j<Lesson>(r)),
  messages: (id: number) => fetch(`/api/doc/${id}/messages`).then((r) => j<Msg[]>(r)),
  notebook: (id: number) => fetch(`/api/doc/${id}/notebook`).then((r) => j<Notebook>(r)),
  mistakes: (id: number) => fetch(`/api/doc/${id}/mistakes`).then((r) => j<MistakeList>(r)),
  warmup: (id: number) => post(`/api/doc/${id}/warmup`).then((r) => j<Practice | { items: [] }>(r)),
  cts: (id: number, concept: string) =>
    post(`/api/doc/${id}/cts`, { concept }).then((r) => j<Practice | { items: []; reason: string }>(r)),
  getPractice: (id: number) => fetch(`/api/practice/${id}`).then((r) => j<Practice>(r)),
  chat: (body: {
    doc_id: number
    message: string
    lesson?: { concept: string } | null
    check?: Block | null
    confidence?: string | null
    source?: 'lesson' | 'cts' | 'warmup'
    lesson_id?: number
  }) => post('/api/chat', body).then((r) => j<ChatResult>(r)),
  getSheet: (id: number) => fetch(`/api/sheet/${id}`).then((r) => j<Sheet>(r)),
  putSheet: (id: number, body: { title?: string; markdown?: string }) =>
    fetch(`/api/sheet/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => j<{ ok: boolean }>(r)),
  delSheet: (id: number) => fetch(`/api/sheet/${id}`, { method: 'DELETE' }).then((r) => j<{ ok: boolean }>(r)),
  updateSheet: (id: number) => post(`/api/sheet/${id}/update`).then((r) => j<{ updated: boolean }>(r)),
  goal: () => fetch('/api/goal').then((r) => j<Goal>(r)),
  setGoal: (doc_id: number, text: string) => post('/api/goal', { doc_id, text }).then((r) => j<Goal>(r)),
}

export type Ledger = { concepts: Record<string, { id: number; name: string; statement: string; status: 'todo' | 'taught' | 'checked'; page: number | null }[]>; taught: number; total: number }
