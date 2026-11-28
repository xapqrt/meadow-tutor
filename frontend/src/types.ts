export interface Doc {
  id: number
  goal?: 'jee' | 'general'
  name: string
  kind: string
  subject: string | null
  chapter: string | null
  pages: number
  ocr: { total: number; done: number; running: boolean }
}

export interface Chapter {
  id: number
  subject: string | null
  chapter: string
  pages: number
  concepts: number
  progress: number
  last: number | null
  mastery: number | null
  mistakes: number
  sheets: number
}

export interface Diagram {
  xrange?: number[]
  yrange?: number[]
  points?: { x: number; y: number; label?: string; draggable?: boolean }[]
  readouts?: { label: string; expr: string }[]
  vectors?: { x1: number; y1: number; x2: number; y2: number; label?: string }[]
  curves?: { expr: string; label?: string }[]
  circles?: { cx: number; cy: number; r: number }[]
  sliders?: { name: string; min: number; max: number; value: number }[]
  caption?: string
}

export interface Block {
  type: 'explain' | 'equation' | 'diagram' | 'worked_example' | 'predict' | 'check' | 'recap'
  text?: string
  latex?: string
  title?: string
  steps?: { say: string; latex?: string }[]
  diagram?: Diagram
  question?: string
  format?: 'mcq' | 'integer' | 'typed'
  options?: string[]
  answer?: string
  solution?: string
  misconceptions?: string[]
  verified?: boolean | null
  source_page?: number
  // CTS practice items carry the original page image
  label?: string
  image?: { doc_id: number; page: number }
  solution_doc_id?: number
  solution_page?: number
  from_key?: boolean
  concept?: string
}

export interface Lesson {
  id: number
  start: number
  end: number
  concept: string
  blocks: Block[]
}

export interface Practice {
  id: number
  title: string
  items: Block[]
}

export interface Msg {
  role: 'student' | 'tutor'
  text: string
  kind?: 'text' | 'lesson' | 'sheet' | 'practice' | 'turn' | 'cts'
  id?: number
  ref?: number | null
  ts?: number | null
}

export type Item =
  | { key: string; type: 'msg'; role: 'student' | 'tutor'; text: string }
  | { key: string; type: 'lesson'; lesson: Lesson }
  | { key: string; type: 'practice'; practice: Practice }
  | { key: string; type: 'sheet'; id: number; title: string }
  | { key: string; type: 'working'; text: string }

export interface Notebook {
  lessons: { id: number; concept: string; start: number; end: number; ts: number | null; mastery: number | null }[]
  sheets: { id: number; title: string; kind: string; ts: number; updated: number | null }[]
  mistakes: number
  updating: number[]
}

export interface Sheet {
  id: number
  doc_id: number
  title: string
  markdown: string
  kind: string
  ts: number
  updated: number | null
}

export interface MistakeList {
  items: { id: number; concept: string; question: string; student: string; tag: string; confidence: string | null; ts: number }[]
  by_tag: Record<string, number>
}

export interface Goal {
  goal: null | {
    text: string
    summary: string
    target: { concepts: number; cts: number; review: number }
    done: { concepts: number; cts: number; review: number }
    minutes_left: number
    progress: number
    per_concept_min: number
  }
}

export interface Settings {
  left: boolean
  leftW: number
  rightW: number
  font: 'serif' | 'sans'
  size: number
  accent: string // 'auto' or a hex colour
  focus: boolean
  grid: boolean
  theme: 'meadow' | 'calm' | 'dark' | 'playful'
  motion: boolean
  celebrate: boolean
}
