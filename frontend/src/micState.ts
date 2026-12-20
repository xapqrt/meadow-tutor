/**
 * Pure state-model helpers for Talk mode's microphone indicator and "You" transcript line.
 * Keeps UI state deterministic and testable without depending on WebSocket/WebAudio internals.
 */
import type { VoiceLiveState } from './voiceLive'

export type MicPhase =
  | 'muted'
  | 'connecting'
  | 'loading'
  | 'thinking'
  | 'teacher_speaking'
  | 'user_speaking'
  | 'listening'

export type YouLine =
  | { kind: 'partial'; text: string }
  | { kind: 'final'; text: string }
  | { kind: 'missed'; text: string }
  | { kind: 'hint'; text: string }

/** Real audioLevel threshold (0..1 scale emitted by useVoiceLive) above which we treat the mic as active speech. */
export const SPEAKING_LEVEL_THRESHOLD = 0.08

/** How long after a speech attempt with no partial/final before showing a gentle retry hint. */
export const MISSED_SPEECH_MS = 3500

export type DeriveMicPhaseInput = {
  state: VoiceLiveState
  connected: boolean
  muted: boolean
  pttActive: boolean
  partial: string
  audioLevel: number
  /** True briefly after audioLevel drops below threshold so the speaking meter doesn't flicker between syllables. */
  speakingHold?: boolean
}

/**
 * Derive the single honest microphone phase shown to the student.
 * Precedence ensures `muted` can never be masked by `listening` or `speaking`.
 */
export function deriveMicPhase(input: DeriveMicPhaseInput): MicPhase {
  if (input.muted) return 'muted'
  if (input.state === 'loading') return input.connected ? 'loading' : 'connecting'
  if (input.state === 'thinking') return 'thinking'
  if (input.state === 'speaking') return 'teacher_speaking'
  if (
    input.partial.trim().length > 0 ||
    input.audioLevel >= SPEAKING_LEVEL_THRESHOLD ||
    Boolean(input.speakingHold)
  ) {
    return 'user_speaking'
  }
  return 'listening'
}

export const MIC_PHASE_META: Record<
  MicPhase,
  {
    label: string
    ariaAction: string
    showSpinner: boolean
    showMeter: boolean
  }
> = {
  muted: {
    label: 'Mic off',
    ariaAction: 'Unmute microphone (M)',
    showSpinner: false,
    showMeter: false,
  },
  connecting: {
    label: 'Connecting…',
    ariaAction: 'Mute microphone (M)',
    showSpinner: true,
    showMeter: false,
  },
  loading: {
    label: 'Loading voice…',
    ariaAction: 'Mute microphone (M)',
    showSpinner: true,
    showMeter: false,
  },
  thinking: {
    label: 'Thinking…',
    ariaAction: 'Mute microphone (M)',
    showSpinner: true,
    showMeter: false,
  },
  teacher_speaking: {
    label: 'Teacher speaking',
    ariaAction: 'Mute microphone (M)',
    showSpinner: false,
    showMeter: false,
  },
  user_speaking: {
    label: "You're speaking",
    ariaAction: 'Mute microphone (M)',
    showSpinner: false,
    showMeter: true,
  },
  listening: {
    label: 'Listening',
    ariaAction: 'Mute microphone (M)',
    showSpinner: false,
    showMeter: false,
  },
}

/** Format the short status pill label (keeps PTT guidance visible when holding Space). */
export function getMicStatusLabel(phase: MicPhase, pttActive: boolean): string {
  if (pttActive && phase === 'listening') return 'Listening · release Space'
  return MIC_PHASE_META[phase].label
}

/**
 * Compute 5 normalized bar heights (0.18..1.0) driven directly by the real `audioLevel` (0..1).
 * Returns flat idle heights when muted or silent.
 */
export function computeMeterBars(audioLevel: number, muted: boolean, count = 5): number[] {
  const safeCount = Math.max(1, count)
  const level = muted || !Number.isFinite(audioLevel) ? 0 : Math.min(1, Math.max(0, audioLevel))
  if (level <= 0.01) {
    return Array.from({ length: safeCount }, () => 0.18)
  }
  const mid = (safeCount - 1) / 2
  return Array.from({ length: safeCount }, (_, i) => {
    const dist = mid === 0 ? 0 : Math.abs(i - mid) / mid
    // Slightly taller center bar with gentle side variation for an organic level readout.
    const weight = 1 - dist * 0.42
    const shaped = Math.pow(level, 0.72) * weight
    return Number(Math.min(1, Math.max(0.18, 0.18 + shaped * 0.82)).toFixed(3))
  })
}

export type DeriveYouLineInput = {
  phase: MicPhase
  pttActive: boolean
  partial: string
  /** Last final transcript to display, or empty string once cleared by a new teacher reply. */
  visibleFinal: string
  /** True when the student spoke (or finished PTT) and no transcript came back within the timeout. */
  missedSpeech: boolean
}

/**
 * Determine the live "You" line displayed beneath the mic status.
 * Partial transcript always wins while speaking; final stays visible until the teacher starts answering.
 */
export function deriveYouLine(input: DeriveYouLineInput): YouLine {
  const partial = input.partial.trim()
  if (partial) return { kind: 'partial', text: partial }

  const final = input.visibleFinal.trim()
  if (final) return { kind: 'final', text: final }

  if (input.missedSpeech && input.phase !== 'muted' && input.phase !== 'thinking' && input.phase !== 'teacher_speaking') {
    return { kind: 'missed', text: "Didn't catch that, try again" }
  }

  if (input.phase === 'muted') {
    return { kind: 'hint', text: 'Microphone is muted · press M or click the mic to unmute' }
  }
  if (input.phase === 'connecting' || input.phase === 'loading') {
    return { kind: 'hint', text: 'Starting voice session…' }
  }
  if (input.phase === 'teacher_speaking') {
    return { kind: 'hint', text: 'Mic is open — talk over me to interrupt' }
  }
  if (input.phase === 'thinking') {
    return { kind: 'hint', text: 'Preparing answer…' }
  }
  if (input.pttActive) {
    return { kind: 'hint', text: 'Listening — speak now, then release Space' }
  }
  return { kind: 'hint', text: 'Speak anytime — press M to mute' }
}

/** Should a keyboard event toggle Talk mute with the `M` key? */
export function isMuteShortcut(ev: {
  key: string
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  repeat?: boolean
  target: EventTarget | null
}): boolean {
  if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return false
  if (ev.key.toLowerCase() !== 'm') return false
  const el = ev.target as HTMLElement | null
  if (!el) return true
  const tag = el.tagName?.toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false
  if (el.isContentEditable) return false
  if (typeof el.closest === 'function' && el.closest('input,textarea,select,[contenteditable="true"],math-field')) {
    return false
  }
  return true
}
