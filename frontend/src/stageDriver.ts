/**
 * Pure helpers for teacher-driven Stage mode:
 * - Parse `[open:<lab>]` cues outside fenced code blocks
 * - Strip inline stage/director cues without breaking Markdown newlines or code fences
 * - Decide once-per-turn auto-open eligibility (skipping loaded history)
 * - Format auto-return completion messages for teacher-opened labs
 */

export const OPEN_LABS = [
  'xray',
  'radar',
  'sanity',
  'ghost',
  'triage',
  'counterfactual',
  'dag',
  'chem',
  'stage',
] as const

export type OpenLab = (typeof OPEN_LABS)[number]

const OPEN_LAB_SET: ReadonlySet<string> = new Set(OPEN_LABS)

const FENCE_RE = /```[\s\S]*?```/g
const OPEN_CUE_RE = /\[open:\s*([a-z0-9_-]+)\s*\]/gi
const ANY_CUE_RE = /\[(focus|animate|pause|step|highlight|open):([^\]]+)\]/gi

/** Validate a lab id from `[open:<lab>]` or a Director cue arg. */
export function parseOpenLab(raw: string | null | undefined): OpenLab | null {
  if (!raw) return null
  const id = raw.trim().toLowerCase()
  return OPEN_LAB_SET.has(id) ? (id as OpenLab) : null
}

/** Remove fenced code blocks so cue examples inside code never trigger or get altered. */
function withoutFences(raw: string): string {
  return raw.replace(FENCE_RE, ' ')
}

/** Extract the first valid `[open:<lab>]` cue from a teacher turn (ignoring unknown labs and code blocks). */
export function extractOpenCue(raw: string): OpenLab | null {
  if (!raw) return null
  const outside = withoutFences(raw)
  OPEN_CUE_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = OPEN_CUE_RE.exec(outside))) {
    const valid = parseOpenLab(m[1])
    if (valid) return valid
  }
  return null
}

/**
 * Strip inline stage/director cues (`[focus:...]`, `[animate:...]`, `[pause:...]`, `[step:...]`,
 * `[highlight:...]`, `[open:...]`) for display in TeacherTurn while preserving fenced code blocks
 * and Markdown line breaks.
 */
export function stripStageCues(raw: string): string {
  if (!raw) return ''
  const parts: string[] = []
  let last = 0
  let m: RegExpExecArray | null
  FENCE_RE.lastIndex = 0
  while ((m = FENCE_RE.exec(raw))) {
    if (m.index > last) parts.push(stripProseCues(raw.slice(last, m.index)))
    parts.push(m[0])
    last = FENCE_RE.lastIndex
  }
  if (last < raw.length) {
    const openFence = raw.indexOf('```', last)
    if (openFence >= 0) {
      if (openFence > last) parts.push(stripProseCues(raw.slice(last, openFence)))
      parts.push(raw.slice(openFence))
    } else {
      parts.push(stripProseCues(raw.slice(last)))
    }
  }
  return parts.join('').replace(/\n{3,}/g, '\n\n').trim()
}

function stripProseCues(segment: string): string {
  const cleaned = segment
    .split('\n')
    .map((line) => {
      ANY_CUE_RE.lastIndex = 0
      const hadCue = ANY_CUE_RE.test(line)
      if (!hadCue) return line
      ANY_CUE_RE.lastIndex = 0
      const next = line.replace(ANY_CUE_RE, '').replace(/[ \t]{2,}/g, ' ').trim()
      return next === '' ? null : next
    })
    .filter((line): line is string => line !== null)
    .join('\n')
  return cleaned
}

/** Stable identifier for deduplicating auto-open cues per teacher turn. */
export function teacherCueSignature(docId: number, entryKey: string, text: string): string {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
  }
  return `${docId}:${entryKey}:${text.length}:${hash}`
}

/** Human-friendly message sent back to the teacher when the student completes/closes an auto-opened lab. */
const FINISHED_PHRASES: Record<Exclude<OpenLab, 'stage'>, string> = {
  xray: 'Finished the 45-second X-Ray.',
  radar: 'Finished the 10-second Radar.',
  sanity: 'Finished the 5-second Sanity drill.',
  ghost: 'Finished the Ghost derivation.',
  triage: 'Finished the 15-second Triage sprint.',
  counterfactual: 'Finished the Wrong-Eq lab.',
  dag: 'Finished exploring the Formula DAG.',
  chem: 'Finished the Chem studio.',
}

export function formatLabFinishedMessage(lab: OpenLab, fallbackLabel?: string): string {
  if (lab !== 'stage' && lab in FINISHED_PHRASES) return FINISHED_PHRASES[lab]
  return fallbackLabel ? `Finished ${fallbackLabel}.` : 'Finished the activity.'
}

/**
 * Decide whether a completed teacher entry should trigger `[open:<lab>]` auto-switching.
 * Never triggers on initial chapter history load (entries carrying a DB `msgId` when no live
 * turn was seen for this doc).
 */
export function shouldAutoOpenEntry(params: {
  docId: number
  entryKey: string
  text: string
  live?: boolean
  msgId?: number
  sawLiveForDoc: boolean
  lastHandledSig: string | null
}): { target: OpenLab | null; signature: string; markHandled: boolean } {
  const signature = teacherCueSignature(params.docId, params.entryKey, params.text)
  if (params.live) {
    return { target: null, signature, markHandled: false }
  }
  if (signature === params.lastHandledSig) {
    return { target: null, signature, markHandled: false }
  }
  // Existing DB history loaded on mount/switch without a live turn preceding it.
  if (params.msgId != null && !params.sawLiveForDoc) {
    return { target: null, signature, markHandled: true }
  }
  return { target: extractOpenCue(params.text), signature, markHandled: true }
}
