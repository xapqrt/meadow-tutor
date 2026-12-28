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
export async function teachStream(docId: number, message: string, onEvent: (e: TeachEvent) => void, signal?: AbortSignal, images?: unknown[], confidence?: string | null, opts?: { stageMode?: boolean; stageState?: Record<string, unknown> }) {
  const res = await fetch(`/api/teach/${docId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, images: images?.length ? images : undefined, confidence: confidence ?? undefined, stage_mode: opts?.stageMode ?? false, stage_state: opts?.stageState }), signal })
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


export type XRayProbe = { id: string; idea_id: number; idea_name: string; kind: 'predict' | 'slider' | 'spot' | 'sign'; prompt: string; options?: string[]; correct_index?: number; slider?: { label: string; unit?: string; min: number; max: number; target: number; tolerance: number }; why: string }
export type XRayPack = { run_id: number; doc_id: number; concept: string; probes: XRayProbe[] }
export type XRayDiff = { run_id: number; doc_id: number; concept: string; mastered: { id: string; idea_name: string; seconds: number }[]; gaps: { id: string; idea_name: string; why: string }[]; minutes_saved: number; patch_minutes: number; patch_prompt: string }
export type CounterfactualPreset = { id: string; title: string; subject: string; variable: string; domain: [number, number]; prompt: string; true_expr: string; starter_wrong: string; unit_x: string; unit_y: string; scene: string; hint: string }
export type CounterfactualResult = { match: boolean; variable: string; scene: string; user_latex: string; true_latex: string; xs: number[]; y_true: (number | null)[]; y_user: (number | null)[]; diffs: (number | null)[]; max_diff: number | null; violations: { kind: string; title: string; detail: string }[] }
export type RadarRound = { empty: true; message: string } | { empty: false; q_id: number; label: string; concept: string; text: string; options: string[]; correct_index: number; time_limit: number; triggers: string[]; skeleton: string; why: string }
export type RadarResult = { correct: boolean; seconds: number; triggers: string[]; first_move: string; skeleton: string; why: string; siblings: { q_id: number; label: string; snippet: string }[]; stats: { total: number; accuracy: number; avg_seconds: number } }
export type FormulaDAGData = { chapter: string; roots: { id: string; name: string; latex: string; intuition: string }[]; derived: { id: string; parent_id: string; name: string; latex: string; collapse_steps: string[]; when_it_breaks: string }[] }
export type TrapTwin = { id: number; doc_id: number; original_phrase: string; mutated_phrase: string; mutated_question: string; what_breaks: string; options: string[]; correct_index: number; new_first_step: string }
export type OvernightSession = { doc_id: number; subject: string | null; chapter: string; day: string; concept: string; target_idea: string; due_reviews: number; xray: XRayPack; lab: { title: string; hook: string; jsx: string; director_script: string; minutes: number }; radar: RadarRound; formula_dag: FormulaDAGData; sanity_drills?: SanityDrillItem[]; ghost_derivation?: GhostDeriv; preflight?: PreflightData; chem?: { organic: OrganicPathway[]; inorganic: InorganicException[] }; prepared_at: number }

export type SanityDrillItem = { id: string; topic: string; prompt: string; check_kind: string; options: string[]; correct_index: number; eliminations: string[]; invariant: string }
export type GhostDeriv = { id: string; title: string; fade_level: number; steps: { idx: number; label: string; tex: string; blank: boolean; pivot: boolean; hint: string }[]; variant?: number; variant_count?: number; source?: 'chapter' | 'builtin' }
export type PreflightData = { days: number; total_marks_lost: number; by_mode: { mode: string; label: string; count: number; marks_lost: number }[]; checklist: { mode: string; marks_lost: number; rule: string }[]; recent: { concept: string; mode: string; note: string; marks_lost: number }[] }
export type OrganicPathway = { id: string; title: string; substrate: string; steps: { reagent: string; cleavage: string; intermediate: string; product: string; trap: string }[] }
export type InorganicException = { id: string; group: string; naive_rule: string; actual_order: string; why: string; question: string; options: string[]; correct_index: number }
export type TriageSprintData = { time_per_item: number; items: { q_id: number; label: string; concept: string; text: string; ideal_bucket: string; reason: string }[]; message?: string }
export type TriageResult = { total: number; correct: number; accuracy: number; ev_gain: number; details: { q_id: number; pick: string; ideal: string; ok: boolean }[] }

export const api = {
  sanityDrills: () => fetch('/api/accuracy/sanity-drills').then((r) => j<SanityDrillItem[]>(r)),
  docSanityDrills: (docId: number, refresh = false) =>
    fetch(`/api/doc/${docId}/sanity-drills${refresh ? '?refresh=1' : ''}`).then((r) => j<SanityDrillItem[]>(r)),
  sanityLimit: (b: { expr: string; variable: string; point: string; expected: string }) => post('/api/accuracy/sanity-limit', b).then((r) => j<{ passed: boolean; computed: string; expected: string; expr_latex: string }>(r)),
  ghostStep: (docId: number, fade = 1, variant = 0, refresh = false) =>
    fetch(`/api/doc/${docId}/ghost-step?fade=${fade}&variant=${variant}${refresh ? '&refresh=1' : ''}`).then((r) => j<GhostDeriv>(r)),
  ghostStepCheck: (docId: number, deriv_id: string, step_idx: number, answer: string) => post(`/api/doc/${docId}/ghost-step/check`, { deriv_id, step_idx, answer }).then((r) => j<{ correct: boolean; expected_tex: string; hint: string }>(r)),
  logAutopsy: (b: { doc_id: number; concept: string; mode: string; note: string; marks_lost: number }) => post('/api/accuracy/autopsy', b).then((r) => j<{ id: number; mode: string; marks_lost: number }>(r)),
  preflight: (docId?: number) => fetch(docId ? `/api/accuracy/preflight?doc_id=${docId}` : '/api/accuracy/preflight').then((r) => j<PreflightData>(r)),
  triageSprint: (docId?: number, limit = 8) => fetch(docId ? `/api/accuracy/triage?doc_id=${docId}&limit=${limit}` : `/api/accuracy/triage?limit=${limit}`).then((r) => j<TriageSprintData>(r)),
  triageGrade: (doc_id: number, decisions: { q_id: number; pick: string; ideal_bucket: string }[]) => post('/api/accuracy/triage/grade', { doc_id, decisions }).then((r) => j<TriageResult>(r)),
  chemOrganic: () => fetch('/api/chem/organic').then((r) => j<OrganicPathway[]>(r)),
  chemInorganic: () => fetch('/api/chem/inorganic').then((r) => j<InorganicException[]>(r)),
  xrayStart: (docId: number, concept?: string) => post(`/api/doc/${docId}/xray/start`, { concept }).then((r) => j<XRayPack>(r)),
  xrayEvaluate: (runId: number, responses: { id: string; choice?: number; value?: number; seconds: number }[]) => post(`/api/xray/${runId}/evaluate`, { responses }).then((r) => j<XRayDiff>(r)),
  counterfactualPresets: () => fetch('/api/counterfactual/presets').then((r) => j<CounterfactualPreset[]>(r)),
  counterfactualCompile: (b: { user_expr: string; true_expr: string; variable: string; domain: [number, number]; scene?: string }) => post('/api/counterfactual/compile', b).then((r) => j<CounterfactualResult>(r)),
  radarNext: (docId: number, skip: number[]) => post(`/api/doc/${docId}/radar/next`, { skip }).then((r) => j<RadarRound>(r)),
  radarAttempt: (docId: number, b: { q_id: number; choice: number; correct_index: number; seconds: number; picked_triggers: string[] }) => post(`/api/doc/${docId}/radar/attempt`, b).then((r) => j<RadarResult>(r)),
  formulaDag: (docId: number, refresh = false) => fetch(`/api/doc/${docId}/formula-dag?refresh=${refresh ? 'true' : 'false'}`).then((r) => j<FormulaDAGData>(r)),
  trapTwin: (docId: number, question: string, solution = '') => post(`/api/doc/${docId}/trap-twin`, { question, solution }).then((r) => j<TrapTwin>(r)),
  overnightSession: (docId?: number) => fetch(docId ? `/api/overnight/session?doc_id=${docId}` : '/api/overnight/session').then((r) => j<{ ready: boolean; session: OvernightSession | null }>(r)),
  overnightPrepare: (docId?: number) => post('/api/overnight/prepare', { doc_id: docId }).then((r) => j<{ ready: boolean; session: OvernightSession }>(r)),
  agent: (docId: number, task: string) => post(`/api/agent/${docId}`, { task }).then((r) => j<Job>(r)),
  job: (id: number) => fetch(`/api/job/${id}`).then((r) => j<Job>(r)),
  jobs: (docId: number) => fetch(`/api/jobs/${docId}`).then((r) => j<Job[]>(r)),
  reviewNext: (last_doc: number | null, skip: number[]) => post('/api/review/next', { last_doc, skip }).then((r) => j<ReviewCard>(r)),
  reviewAnswer: (id: number, b: { answer: string; hinted: boolean; seconds: number; gave_up: boolean; confidence?: string | null }) =>
    post(`/api/review/${id}/answer`, b).then((r) => j<ReviewResult>(r)),
  reviewRate: (id: number, rating: string) => post(`/api/review/${id}/rate`, { rating }).then((r) => j<{ days: number }>(r)),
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
  remap: (id: number) => post(`/api/doc/${id}/remap`).then((r) => j<{ building: string[] }>(r)),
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
  neuroCapabilities: () => fetch('/api/neuro/capabilities').then((r) => j<{ os: string; arch: string; sympy: boolean; scipy: boolean; z3: boolean; rdkit: boolean }>(r)),
  fireTrickle: (doc_id: number, node_id: string, passed: boolean) => post(`/api/doc/${doc_id}/fire/trickle`, { node_id, passed }).then((r) => j<{ direction: string; propagated: { node: string; weight: number }[]; updated_review_cards: number }>(r)),
  fireSync: (doc_id: number, edges: Array<{ parent_id: string; child_id: string; weight?: number }>) => post(`/api/doc/${doc_id}/fire/sync`, { edges }).then((r) => j<{ synced: number }>(r)),
  fireDomino: (doc_id: number) => fetch(`/api/doc/${doc_id}/fire/domino`).then((r) => j<{ targets: { node: string; total_credit: number; refreshes: { node: string; weight: number }[] }[] }>(r)),
  rpktProbe: (doc_id: number, node: string) => fetch(`/api/doc/${doc_id}/rpkt?node=${encodeURIComponent(node)}`).then((r) => j<{ doc_id: number; failed_node: string; steps: { level: string; node: string; weight: number; prompt: string }[] }>(r)),
  neuroSketchDiff: (body: { points: Array<[number, number]>; truth_expr: string; domain: [number, number]; landmarks?: number[] }) => post('/api/neuro/sketch-diff', body).then((r) => j<{ missedDiscontinuities: number[]; signMismatchIntervals: Array<[number, number]>; extremaCountDelta: number; concavityMismatches: Array<[number, number]>; interpretiveSummary: string; truthPoints: Array<[number, number]> }>(r)),
  neuroStepVerify: (body: { step_from: string; step_to: string; variable?: string }) => post('/api/neuro/step-verify', body).then((r) => j<{ status: string; glyph: string; engine: string; message: string; witness: Record<string, unknown> | null }>(r)),
  artsAlign: (doc_id: number, family_id: string) => post(`/api/doc/${doc_id}/arts/align`, { family_id }).then((r) => j<{ family_id: string; aligned: boolean }>(r)),
  artsRecord: (doc_id: number, body: { family_id: string; correct: boolean; rt_ms: number; target_rt_ms?: number }) => post(`/api/doc/${doc_id}/arts/record`, body).then((r) => j<{ family_id: string; streak_fast: number; retired: boolean; priority: number }>(r)),
  neuroVariantMatrices: () => fetch('/api/neuro/variant-matrices').then((r) => j<{ matrices: any[] }>(r)),
  neuroMechanics: (body: { system_id: string; params?: Record<string, number> }) => post('/api/neuro/mechanics', body).then((r) => j<any>(r)),
  neuroMolArrows: (body: { scenario: string; arrows: any[] }) => post('/api/neuro/mol/arrows', body).then((r) => j<{ valid: boolean; violation?: string; causalHint?: string; nextIntermediateSmiles?: string }>(r)),
  neuroMolConformer: (molecule: string) => fetch(`/api/neuro/mol/conformer?molecule=${encodeURIComponent(molecule)}`).then((r) => j<{ molecule: string; engine: string; frames: any[]; allowChairFlip: boolean }>(r)),
  neuroCbmLog: (body: { item_id: string; certainty_tier: number; correct: boolean; doc_id?: number; chapter?: string; concept?: string; prompt?: string; causal_note?: string; rt_ms?: number; marking_scheme?: string }) => post('/api/neuro/cbm/log', body).then((r) => j<{ certainty_tier: number; correct: boolean; brier: number; expected_value: number; actual_marks: number; quarantined: boolean; retest_days: number[] }>(r)),
  neuroCbmStats: () => fetch('/api/neuro/cbm/stats').then((r) => j<{ total: number; brier: number | null; curve: { tier: number; stated: number; actual: number | null; n: number }[]; overconfident_chapters: { chapter: string; bias: number; n: number }[]; quarantine_active: number; quarantine: { id: number; chapter: string; concept: string; causal_note: string; cleared_count: number }[] }>(r)),
  neuroQuarantineResolve: (qid: number, correct: boolean) => post(`/api/neuro/cbm/quarantine/${qid}/resolve`, { correct }).then((r) => j<{ id: number; cleared_count: number; exited: boolean }>(r)),
}

export type Ledger = { concepts: Record<string, { id: number; name: string; statement: string; status: 'todo' | 'taught' | 'checked'; page: number | null }[]>; taught: number; total: number }
