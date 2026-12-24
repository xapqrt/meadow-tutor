/**
 * Pure domain helpers for Lesson Slides:
 * builds a slide deck from chapter entries (one slide per teacher turn),
 * extracts human-readable titles from `meta.concept`, headings, or first sentence,
 * and manages non-disruptive navigation when new teacher turns arrive.
 */
import { stripStageCues } from './stageDriver'

export type SlideEntryInput = {
  key: string
  kind: 'student' | 'teacher' | 'cts' | 'sheet' | 'note' | 'job'
  text?: string
  live?: boolean
  msgId?: number
  ts?: number | null
}

export type Slide = {
  /** Stable id across message reloads (`m:<msgId>` when saved, else entry key). */
  id: string
  /** 0-based position in the deck. */
  index: number
  /** Persisted DB message id, if saved. */
  msgId?: number
  /** Entry key from App state. */
  entryKey: string
  /** Original raw Markdown including any ```meta block. */
  markdown: string
  /** Display Markdown with stage/director cues removed. */
  cleanMarkdown: string
  /** Concept name from trailing ```meta block, if present. */
  concept: string | null
  /** Short readable title for the slide bar and overview strip. */
  title: string
  /** Student question/message that led to this teacher turn, if any. */
  studentPrompt: string | null
  /** Unix timestamp in seconds, if known. */
  ts: number | null
  /** True while this turn is streaming. */
  live: boolean
  /** True for the newest slide in the deck. */
  isLatest: boolean
}

export type SlideCursor = {
  /** null = following the live (newest) lesson; string = pinned to that slide id. */
  viewingSlideId: string | null
  /** Number of slides present when the student stepped into history (or last dismissed badge). */
  seenCountWhenBrowsing: number
}

export const LIVE_SLIDE_CURSOR: SlideCursor = {
  viewingSlideId: null,
  seenCountWhenBrowsing: 0,
}

const META_BLOCK_RE = /```meta\s*([\s\S]*?)```/gi
const FENCE_BLOCK_RE = /```[\s\S]*?```/g
const HEADING_RE = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*$/m
const SYNTHETIC_OPENER = '__start__'
const MAX_TITLE_LEN = 60

/** Parse the concept field from a turn's ```meta JSON block, if present and non-empty. */
export function extractConceptFromMeta(markdown: string): string | null {
  if (!markdown) return null
  META_BLOCK_RE.lastIndex = 0
  let match: RegExpExecArray | null
  let lastConcept: string | null = null
  while ((match = META_BLOCK_RE.exec(markdown))) {
    try {
      const parsed = JSON.parse(match[1]) as { concept?: unknown }
      if (typeof parsed?.concept === 'string') {
        const clean = parsed.concept.trim()
        if (clean) lastConcept = clean
      }
    } catch {
      // Ignore malformed or streaming meta JSON
    }
  }
  return lastConcept
}

/** Strip inline markdown formatting and simplify inline math for compact plain-text titles. */
function cleanInlineTitleText(raw: string): string {
  return raw
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$([^$\n]+)\$/g, (_, m: string) =>
      m
        .replace(/\\(?:text|mathrm|mathbf|mathit)\{([^}]*)\}/g, '$1')
        .replace(/\\[a-zA-Z]+/g, ' ')
        .replace(/[{}]/g, '')
        .trim(),
    )
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\(?\[\[[^\]]*\]\]\)?/g, '')
    .replace(/==([^=]+)==/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)[*_]([^*_]+)[*_]/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Trim a title cleanly on a word boundary when longer than maxLen. */
export function trimTitle(raw: string, maxLen = MAX_TITLE_LEN): string {
  const clean = raw.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  const slice = clean.slice(0, Math.max(1, maxLen - 1))
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxLen * 0.5) ? slice.slice(0, lastSpace) : slice
  return `${cut.replace(/[\s,;:.–—-]+$/, '')}…`
}

/** Extract the first sentence from plain text without breaking decimal numbers. */
function firstSentence(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (ch !== '.' && ch !== '!' && ch !== '?') continue
    const prev = trimmed[i - 1] ?? ''
    const next = trimmed[i + 1] ?? ''
    if (ch === '.' && /\d/.test(prev) && /\d/.test(next)) continue
    if (ch === '.' && next === '.') continue
    if (i === trimmed.length - 1 || /\s/.test(next)) {
      return trimmed.slice(0, i + 1).trim()
    }
  }
  return trimmed
}

/**
 * Derive a slide's title:
 * 1. `meta.concept` when present
 * 2. First Markdown heading outside fenced blocks
 * 3. First sentence of prose outside fenced blocks
 * 4. Fallback label (`fallback`)
 */
export function extractSlideTitle(markdown: string, fallback = 'Interactive stage'): string {
  const concept = extractConceptFromMeta(markdown)
  if (concept) return trimTitle(cleanInlineTitleText(concept) || concept)

  const withoutCuesAndFences = stripStageCues(markdown.replace(FENCE_BLOCK_RE, '\n'))
  const headingMatch = HEADING_RE.exec(withoutCuesAndFences)
  if (headingMatch) {
    const heading = cleanInlineTitleText(headingMatch[1])
    if (heading) return trimTitle(heading)
  }

  const lines = withoutCuesAndFences
    .split('\n')
    .map((line) => line.replace(/^[ \t]*(?:>|[-*+]|\d+\.)[ \t]+/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('```'))

  if (lines.length > 0) {
    const candidate = cleanInlineTitleText(lines.join(' '))
      .replace(/^Key idea:\s*/i, '')
      .trim()
    if (candidate) {
      return trimTitle(firstSentence(candidate))
    }
  }

  return fallback
}

/** Stable identifier for a teacher slide (uses DB msgId when available so message reloads preserve position). */
export function slideIdForEntry(entry: Pick<SlideEntryInput, 'key' | 'msgId'>): string {
  return entry.msgId != null ? `m:${entry.msgId}` : `k:${entry.key}`
}

/**
 * Build an ordered slide deck from a chapter's entries.
 * Each non-empty teacher turn becomes one slide paired with the student message that prompted it.
 */
export function buildSlides(
  entries: readonly SlideEntryInput[],
  tsByMsgId?: Readonly<Record<number, number | null>>,
): Slide[] {
  const rawSlides: Omit<Slide, 'index' | 'isLatest'>[] = []
  let pendingStudentPrompt: string | null = null

  for (const entry of entries) {
    if (entry.kind === 'student') {
      const txt = (entry.text ?? '').trim()
      if (txt && txt !== SYNTHETIC_OPENER) {
        pendingStudentPrompt = txt
      }
      continue
    }
    if (entry.kind !== 'teacher') continue

    const markdown = entry.text ?? ''
    if (!markdown.trim() && !entry.live) continue

    const concept = extractConceptFromMeta(markdown)
    const fallback = `Slide ${rawSlides.length + 1}`
    const title = markdown.trim() ? extractSlideTitle(markdown, fallback) : 'Writing slide…'
    const cleanMarkdown = stripStageCues(markdown)
    const resolvedTs =
      entry.ts != null
        ? entry.ts
        : entry.msgId != null && tsByMsgId && tsByMsgId[entry.msgId] != null
          ? tsByMsgId[entry.msgId]!
          : null

    rawSlides.push({
      id: slideIdForEntry(entry),
      msgId: entry.msgId,
      entryKey: entry.key,
      markdown,
      cleanMarkdown,
      concept,
      title,
      studentPrompt: pendingStudentPrompt,
      ts: resolvedTs,
      live: Boolean(entry.live),
    })
    pendingStudentPrompt = null
  }

  const lastIdx = rawSlides.length - 1
  return rawSlides.map((s, index) => ({
    ...s,
    index,
    isLatest: index === lastIdx,
  }))
}

/** Clamp a slide index into valid bounds `[0, length - 1]`, or `-1` for an empty deck. */
export function clampSlideIndex(index: number, total: number): number {
  if (total <= 0) return -1
  if (!Number.isFinite(index)) return total - 1
  return Math.max(0, Math.min(total - 1, Math.trunc(index)))
}

/** Resolve the active slide index and whether the student is viewing a past slide or live. */
export function resolveSlideView(
  slides: readonly Slide[],
  cursor: SlideCursor,
): {
  activeIndex: number
  activeSlide: Slide | null
  isBrowsingPast: boolean
  newSlideCount: number
  hasNewSlide: boolean
} {
  if (slides.length === 0) {
    return {
      activeIndex: -1,
      activeSlide: null,
      isBrowsingPast: false,
      newSlideCount: 0,
      hasNewSlide: false,
    }
  }

  if (cursor.viewingSlideId === null) {
    const lastIdx = slides.length - 1
    return {
      activeIndex: lastIdx,
      activeSlide: slides[lastIdx],
      isBrowsingPast: false,
      newSlideCount: 0,
      hasNewSlide: false,
    }
  }

  const foundIdx = slides.findIndex((s) => s.id === cursor.viewingSlideId)
  if (foundIdx === -1) {
    // Pinned slide disappeared (e.g. chapter switch or history reset): return cleanly to live.
    const lastIdx = slides.length - 1
    return {
      activeIndex: lastIdx,
      activeSlide: slides[lastIdx],
      isBrowsingPast: false,
      newSlideCount: 0,
      hasNewSlide: false,
    }
  }

  const newSlideCount = Math.max(0, slides.length - cursor.seenCountWhenBrowsing)
  return {
    activeIndex: foundIdx,
    activeSlide: slides[foundIdx],
    isBrowsingPast: true,
    newSlideCount,
    hasNewSlide: newSlideCount > 0,
  }
}

/** Move one slide backward. From live, pins the slide immediately before the newest. */
export function goPrevSlide(slides: readonly Slide[], cursor: SlideCursor): SlideCursor {
  if (slides.length <= 1) return LIVE_SLIDE_CURSOR
  const { activeIndex, isBrowsingPast } = resolveSlideView(slides, cursor)
  const targetIdx = clampSlideIndex(activeIndex - 1, slides.length)
  return {
    viewingSlideId: slides[targetIdx].id,
    seenCountWhenBrowsing: isBrowsingPast ? cursor.seenCountWhenBrowsing : slides.length,
  }
}

/** Move one slide forward. Reaching or advancing past the newest slide returns to live. */
export function goNextSlide(slides: readonly Slide[], cursor: SlideCursor): SlideCursor {
  if (slides.length === 0 || cursor.viewingSlideId === null) return LIVE_SLIDE_CURSOR
  const { activeIndex } = resolveSlideView(slides, cursor)
  const targetIdx = activeIndex + 1
  if (targetIdx >= slides.length - 1) return LIVE_SLIDE_CURSOR
  return {
    viewingSlideId: slides[targetIdx].id,
    seenCountWhenBrowsing: cursor.seenCountWhenBrowsing,
  }
}

/** Jump directly to a slide index. Jumping to the newest slide returns to live mode. */
export function goToSlide(slides: readonly Slide[], index: number, cursor: SlideCursor): SlideCursor {
  if (slides.length === 0) return LIVE_SLIDE_CURSOR
  const targetIdx = clampSlideIndex(index, slides.length)
  if (targetIdx >= slides.length - 1) return LIVE_SLIDE_CURSOR
  return {
    viewingSlideId: slides[targetIdx].id,
    seenCountWhenBrowsing: cursor.viewingSlideId !== null ? cursor.seenCountWhenBrowsing : slides.length,
  }
}

/** Format a Unix timestamp in seconds for a quiet slide header label. */
export function formatSlideTimestamp(ts: number | null): string {
  if (ts == null || !Number.isFinite(ts) || ts <= 0) return ''
  try {
    const d = new Date(ts * 1000)
    const now = new Date()
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    const timeStr = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    if (sameDay) return timeStr
    const dateStr = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    return `${dateStr}, ${timeStr}`
  } catch {
    return ''
  }
}

/** Should an arrow key navigate slides (ignored inside editable inputs or with modifiers)? */
export function isSlideNavShortcut(ev: {
  key: string
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  target: EventTarget | null
}): 'prev' | 'next' | null {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return null
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return null
  const el = ev.target as HTMLElement | null
  if (el) {
    const tag = el.tagName?.toUpperCase()
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return null
    if (el.isContentEditable) return null
    if (
      typeof el.closest === 'function' &&
      el.closest('input,textarea,select,[contenteditable="true"],math-field,[role="slider"]')
    ) {
      return null
    }
  }
  return ev.key === 'ArrowLeft' ? 'prev' : 'next'
}
