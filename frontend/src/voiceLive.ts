/**
 * Pure, testable helpers for the live voice tutor WebSocket protocol.
 * Protocol reference: docs/voice-live-protocol.md
 */

export const VOICE_LIVE_PREFS_KEY = 'voice.live.v1'
export const VOICE_CAPTURE_SAMPLE_RATE = 16000
export const VOICE_FRAME_MS = 40
export const VOICE_DEFAULT_PLAYBACK_RATE = 24000

export type VoiceOption = { id: string; label: string }
export type VoiceModelOption = { id: string; label: string }
export type VoiceLiveState = 'idle' | 'loading' | 'listening' | 'thinking' | 'speaking'
export type VoiceCueKind = 'open' | 'focus' | 'animate' | 'pause' | 'step' | 'highlight'

export type VoiceWordTiming = {
  w: string
  start: number
  end: number
}

export type VoiceSpeechSignals = {
  pause_before_s?: number
  fillers?: number
  restarts?: number
  words_per_min?: number
  duration_s?: number
}

export type VoiceLivePrefs = {
  voice: string | null
  tts: string | null
  rate: number
}

export const DEFAULT_VOICE_PREFS: VoiceLivePrefs = {
  voice: null,
  tts: null,
  rate: 1.0,
}

export type VoiceClientMessage =
  | { type: 'hello'; voice: string | null; tts: string | null; rate: number }
  | { type: 'settings'; voice: string | null; tts: string | null; rate: number }
  | { type: 'interrupt' }
  | { type: 'text'; text: string }
  | { type: 'mute'; on: boolean }

export type VoiceServerMessage =
  | { type: 'ready'; tts: string; voices: VoiceOption[]; models: VoiceModelOption[] }
  | { type: 'state'; state: Exclude<VoiceLiveState, 'idle'> }
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string; signals?: VoiceSpeechSignals }
  | { type: 'backchannel'; audio: string; sampleRate: number }
  | { type: 'teacher_text'; delta: string }
  | { type: 'say'; id: number; text: string; audio: string; sampleRate: number; words: VoiceWordTiming[] }
  | { type: 'cue'; kind: VoiceCueKind; arg: string }
  | { type: 'turn_end' }
  | { type: 'stopped' }
  | { type: 'error'; message: string }

const VALID_SERVER_STATES = new Set(['listening', 'thinking', 'speaking', 'loading'])
const VALID_CUE_KINDS = new Set(['open', 'focus', 'animate', 'pause', 'step', 'highlight'])

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function parseOptionList(raw: unknown): VoiceOption[] {
  if (!Array.isArray(raw)) return []
  const out: VoiceOption[] = []
  for (const item of raw) {
    if (isRecord(item) && typeof item.id === 'string' && typeof item.label === 'string') {
      out.push({ id: item.id, label: item.label })
    }
  }
  return out
}

function parseWordTimings(raw: unknown): VoiceWordTiming[] {
  if (!Array.isArray(raw)) return []
  const out: VoiceWordTiming[] = []
  for (const item of raw) {
    if (
      isRecord(item) &&
      typeof item.w === 'string' &&
      typeof item.start === 'number' &&
      Number.isFinite(item.start) &&
      typeof item.end === 'number' &&
      Number.isFinite(item.end)
    ) {
      out.push({ w: item.w, start: Math.max(0, item.start), end: Math.max(item.start, item.end) })
    }
  }
  return out
}

function parseSignals(raw: unknown): VoiceSpeechSignals | undefined {
  if (!isRecord(raw)) return undefined
  const out: VoiceSpeechSignals = {}
  const keys = ['pause_before_s', 'fillers', 'restarts', 'words_per_min', 'duration_s'] as const
  for (const k of keys) {
    const val = raw[k]
    if (typeof val === 'number' && Number.isFinite(val)) out[k] = val
  }
  return Object.keys(out).length ? out : undefined
}

/** Parse and validate a JSON frame from the voice live WebSocket server. */
export function parseServerMessage(raw: string): VoiceServerMessage | null {
  if (!raw || typeof raw !== 'string') return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data) || typeof data.type !== 'string') return null

  switch (data.type) {
    case 'ready':
      return {
        type: 'ready',
        tts: typeof data.tts === 'string' ? data.tts : '',
        voices: parseOptionList(data.voices),
        models: parseOptionList(data.models),
      }
    case 'state':
      if (typeof data.state !== 'string' || !VALID_SERVER_STATES.has(data.state)) return null
      return { type: 'state', state: data.state as Exclude<VoiceLiveState, 'idle'> }
    case 'partial':
      if (typeof data.text !== 'string') return null
      return { type: 'partial', text: data.text }
    case 'final':
      if (typeof data.text !== 'string') return null
      return { type: 'final', text: data.text, signals: parseSignals(data.signals) }
    case 'backchannel':
      if (typeof data.audio !== 'string') return null
      return {
        type: 'backchannel',
        audio: data.audio,
        sampleRate:
          typeof data.sampleRate === 'number' && Number.isFinite(data.sampleRate) && data.sampleRate > 0
            ? data.sampleRate
            : VOICE_DEFAULT_PLAYBACK_RATE,
      }
    case 'teacher_text':
      if (typeof data.delta !== 'string') return null
      return { type: 'teacher_text', delta: data.delta }
    case 'say':
      if (typeof data.audio !== 'string') return null
      return {
        type: 'say',
        id: typeof data.id === 'number' && Number.isFinite(data.id) ? data.id : 0,
        text: typeof data.text === 'string' ? data.text : '',
        audio: data.audio,
        sampleRate:
          typeof data.sampleRate === 'number' && Number.isFinite(data.sampleRate) && data.sampleRate > 0
            ? data.sampleRate
            : VOICE_DEFAULT_PLAYBACK_RATE,
        words: parseWordTimings(data.words),
      }
    case 'cue':
      if (typeof data.kind !== 'string' || !VALID_CUE_KINDS.has(data.kind)) return null
      return {
        type: 'cue',
        kind: data.kind as VoiceCueKind,
        arg: typeof data.arg === 'string' ? data.arg : '',
      }
    case 'turn_end':
      return { type: 'turn_end' }
    case 'stopped':
      return { type: 'stopped' }
    case 'error':
      return {
        type: 'error',
        message: typeof data.message === 'string' ? data.message : 'Voice session encountered an error.',
      }
    default:
      return null
  }
}

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return DEFAULT_VOICE_PREFS.rate
  return Math.min(2.0, Math.max(0.6, Math.round(rate * 100) / 100))
}

export function loadVoicePrefs(storage?: Pick<Storage, 'getItem'> | null): VoiceLivePrefs {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
    if (!store) return { ...DEFAULT_VOICE_PREFS }
    const raw = store.getItem(VOICE_LIVE_PREFS_KEY)
    if (!raw) return { ...DEFAULT_VOICE_PREFS }
    const parsed = JSON.parse(raw) as unknown
    if (!isRecord(parsed)) return { ...DEFAULT_VOICE_PREFS }
    return {
      voice: typeof parsed.voice === 'string' && parsed.voice.length > 0 ? parsed.voice : null,
      tts: typeof parsed.tts === 'string' && parsed.tts.length > 0 ? parsed.tts : null,
      rate: typeof parsed.rate === 'number' ? clampRate(parsed.rate) : DEFAULT_VOICE_PREFS.rate,
    }
  } catch {
    return { ...DEFAULT_VOICE_PREFS }
  }
}

export function saveVoicePrefs(prefs: VoiceLivePrefs, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
    if (!store) return
    store.setItem(
      VOICE_LIVE_PREFS_KEY,
      JSON.stringify({
        voice: prefs.voice || null,
        tts: prefs.tts || null,
        rate: clampRate(prefs.rate),
      }),
    )
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function buildVoiceWsUrl(docId: number, loc?: { protocol: string; host: string }): string {
  const source =
    loc ??
    (typeof window !== 'undefined'
      ? { protocol: window.location.protocol, host: window.location.host }
      : { protocol: 'http:', host: '127.0.0.1:8787' })
  const wsProto = source.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${wsProto}//${source.host}/api/voice/live?doc=${encodeURIComponent(String(docId))}`
}

/**
 * Downsample mono Float32 PCM audio to `targetSampleRate` (default 16 kHz).
 * Uses area-averaging (boxcar) when downsampling to reduce aliasing without heavy allocations.
 */
export function downsampleTo16k(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = VOICE_CAPTURE_SAMPLE_RATE,
): Float32Array {
  if (input.length === 0) return new Float32Array(0)
  if (!Number.isFinite(inputSampleRate) || inputSampleRate <= 0) return new Float32Array(0)
  if (Math.abs(inputSampleRate - targetSampleRate) < 1) {
    return input.slice()
  }
  const ratio = inputSampleRate / targetSampleRate
  const outLength = Math.max(1, Math.floor(input.length / ratio))
  const out = new Float32Array(outLength)
  if (ratio > 1) {
    let offsetResult = 0
    let offsetBuffer = 0
    while (offsetResult < outLength) {
      const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio))
      let sum = 0
      let count = 0
      for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
        sum += input[i]
        count++
      }
      out[offsetResult] = count > 0 ? sum / count : 0
      offsetResult++
      offsetBuffer = nextOffsetBuffer
    }
    return out
  }
  // Upsampling fallback via linear interpolation
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio
    const idx = Math.floor(pos)
    const frac = pos - idx
    const a = input[idx] ?? 0
    const b = input[Math.min(input.length - 1, idx + 1)] ?? a
    out[i] = a + (b - a) * frac
  }
  return out
}

/** Encode mono Float32 samples in [-1, 1] into little-endian Int16 PCM. */
export function floatToPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
  }
  return out
}

/** Decode little-endian Int16 PCM samples to mono Float32 in [-1, 1]. */
export function pcm16ToFloat32(pcm: Int16Array): Float32Array {
  const out = new Float32Array(pcm.length)
  for (let i = 0; i < pcm.length; i++) {
    out[i] = pcm[i] / (pcm[i] < 0 ? 0x8000 : 0x7fff)
  }
  return out
}

/** Pack Int16Array into a little-endian ArrayBuffer (safe across host endianness). */
export function pcm16ToBytes(pcm: Int16Array): Uint8Array {
  const bytes = new Uint8Array(pcm.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(i * 2, pcm[i], true)
  }
  return bytes
}

/** Encode Int16 PCM samples as base64 little-endian bytes. */
export function encodePcm16Base64(pcm: Int16Array): string {
  const bytes = pcm16ToBytes(pcm)
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)  // browsers and Node 16+ both have btoa/atob
}

/** Decode base64 little-endian PCM16 bytes directly into mono Float32 audio. */
export function decodePcm16Base64(b64: string): Float32Array<ArrayBuffer> {
  if (!b64) return new Float32Array(0)
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const sampleCount = Math.floor(bytes.byteLength / 2)
  if (sampleCount === 0) return new Float32Array(0)
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2)
  const out = new Float32Array(sampleCount)
  for (let i = 0; i < sampleCount; i++) {
    const sample = view.getInt16(i * 2, true)
    out[i] = sample < 0 ? sample / 0x8000 : sample / 0x7fff
  }
  return out
}

/** Compute root-mean-square energy of a mono audio frame. */
export function computeRmsEnergy(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i]
  }
  return Math.sqrt(sum / samples.length)
}

export type VadOptions = {
  /** Minimum absolute RMS energy threshold before speech is considered. */
  minThreshold?: number
  /** Multiplier applied to the adaptive noise floor. */
  floorMultiplier?: number
  /** Sustained speech duration (ms) required to trigger a barge-in interrupt. */
  bargeInMs?: number
  /** Silence duration (ms) before resetting the active speaking segment. */
  hangoverMs?: number
  /** Upper bound for the adaptive noise floor so loud noise doesn't deafen the VAD. */
  maxNoiseFloor?: number
}

export type VadState = {
  noiseFloor: number
  activeMs: number
  silenceMs: number
  speaking: boolean
  triggered: boolean
  lastEnergy: number
}

const DEFAULT_VAD_OPTIONS: Required<VadOptions> = {
  minThreshold: 0.018,
  floorMultiplier: 3.2,
  bargeInMs: 260,
  hangoverMs: 240,
  maxNoiseFloor: 0.06,
}

export function createVadState(initialNoiseFloor = 0.004): VadState {
  return {
    noiseFloor: Math.max(0.001, Math.min(DEFAULT_VAD_OPTIONS.maxNoiseFloor, initialNoiseFloor)),
    activeMs: 0,
    silenceMs: 0,
    speaking: false,
    triggered: false,
    lastEnergy: 0,
  }
}

/**
 * Advance the client-side adaptive energy VAD by one frame.
 * When `teacherSpeaking` is true, `bargeIn` fires once after continuous speech
 * exceeds `bargeInMs` (~260 ms) above the adaptive threshold.
 */
export function stepVad(
  prev: VadState,
  frameRms: number,
  frameMs: number,
  teacherSpeaking: boolean,
  opts?: VadOptions,
): { state: VadState; isSpeech: boolean; bargeIn: boolean; threshold: number } {
  const cfg = { ...DEFAULT_VAD_OPTIONS, ...opts }
  const energy = Number.isFinite(frameRms) && frameRms > 0 ? frameRms : 0
  const dt = Number.isFinite(frameMs) && frameMs > 0 ? frameMs : VOICE_FRAME_MS

  // When the teacher is speaking, require slightly higher energy to resist acoustic echo.
  const effectiveFloorMult = teacherSpeaking ? cfg.floorMultiplier * 1.15 : cfg.floorMultiplier
  const threshold = Math.max(
    teacherSpeaking ? cfg.minThreshold * 1.25 : cfg.minThreshold,
    prev.noiseFloor * effectiveFloorMult,
  )
  const isSpeech = energy >= threshold

  let noiseFloor = prev.noiseFloor
  let activeMs = prev.activeMs
  let silenceMs = prev.silenceMs
  let speaking = prev.speaking
  let triggered = prev.triggered
  let bargeIn = false

  if (isSpeech) {
    activeMs += dt
    silenceMs = 0
    speaking = true
    if (teacherSpeaking && !triggered && activeMs >= cfg.bargeInMs) {
      bargeIn = true
      triggered = true
    }
  } else {
    // Adapt noise floor smoothly during non-speech frames.
    const alpha = energy < noiseFloor ? 0.12 : 0.03
    noiseFloor = Math.max(0.001, Math.min(cfg.maxNoiseFloor, noiseFloor * (1 - alpha) + energy * alpha))
    if (speaking) {
      silenceMs += dt
      if (silenceMs >= cfg.hangoverMs) {
        speaking = false
        activeMs = 0
        silenceMs = 0
        triggered = false
      }
    } else {
      activeMs = 0
      triggered = false
    }
  }

  return {
    state: { noiseFloor, activeMs, silenceMs, speaking, triggered, lastEnergy: energy },
    isSpeech,
    bargeIn,
    threshold,
  }
}

export function resetVadTrigger(state: VadState): VadState {
  return { ...state, activeMs: 0, silenceMs: 0, speaking: false, triggered: false }
}

/**
 * Estimate word timings proportionally to character length when a `say` clip lacks server timings.
 */
export function estimateWordTimings(text: string, durationSec: number): VoiceWordTiming[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0 || durationSec <= 0) return []
  const weights = tokens.map((w) => Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, '').length || w.length))
  const total = weights.reduce((a, b) => a + b, 0)
  let t = 0
  return tokens.map((w, i) => {
    const span = (weights[i] / total) * durationSec
    const start = t
    const end = i === tokens.length - 1 ? durationSec : t + span
    t = end
    return { w, start, end }
  })
}

/**
 * Look up the active word index for a clip playing at `elapsedSec` from its start.
 * Keeps highlighting the last started word during short inter-word pauses.
 */
export function findWordIndexAtTime(words: readonly VoiceWordTiming[], elapsedSec: number): number {
  if (!words.length || !Number.isFinite(elapsedSec) || elapsedSec < 0) return -1
  if (elapsedSec < words[0].start) return -1
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (elapsedSec >= w.start && elapsedSec < w.end) return i
    const next = words[i + 1]
    if (next && elapsedSec >= w.end && elapsedSec < next.start) return i
  }
  return words.length - 1
}

/**
 * Gapless AudioContext clip scheduling math.
 * Schedules back-to-back with `nextPlayTime` when a previous clip is still queued,
 * otherwise adds a tiny `leadInSec` so the audio hardware never clips the attack.
 */
export function computeClipSchedule(
  now: number,
  nextPlayTime: number,
  durationSec: number,
  leadInSec = 0.02,
): { startAt: number; endAt: number } {
  const safeNow = Number.isFinite(now) ? now : 0
  const safeDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0
  const safeLead = Number.isFinite(leadInSec) && leadInSec >= 0 ? leadInSec : 0
  const startAt = nextPlayTime > safeNow + 0.005 ? nextPlayTime : safeNow + safeLead
  return { startAt, endAt: startAt + safeDur }
}

/**
 * Inline AudioWorkletProcessor module loaded via Blob URL.
 * Accumulates mono input, downsamples to 16 kHz PCM16, and posts ~40 ms binary frames + RMS energy.
 */
export function createCaptureWorkletSource(
  targetSampleRate = VOICE_CAPTURE_SAMPLE_RATE,
  frameMs = VOICE_FRAME_MS,
): string {
  const targetSamples = Math.max(160, Math.round((targetSampleRate * frameMs) / 1000))
  return `
class VoiceCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = ${targetSampleRate};
    this.frameSize = ${targetSamples};
    this.ratio = sampleRate / this.targetRate;
    this.accum = [];
    this.resamplePos = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;
    const ch = input[0];
    if (Math.abs(this.ratio - 1) < 0.001) {
      for (let i = 0; i < ch.length; i++) this.accum.push(ch[i]);
    } else {
      // Boxcar downsample incremental pass
      let pos = this.resamplePos;
      while (pos + this.ratio <= ch.length) {
        const start = Math.floor(pos);
        const end = Math.min(ch.length, Math.floor(pos + this.ratio));
        let sum = 0;
        let count = 0;
        for (let i = start; i < end; i++) {
          sum += ch[i];
          count++;
        }
        this.accum.push(count > 0 ? sum / count : ch[start]);
        pos += this.ratio;
      }
      this.resamplePos = pos - ch.length;
      if (this.resamplePos < 0) this.resamplePos = 0;
    }

    while (this.accum.length >= this.frameSize) {
      const slice = this.accum.splice(0, this.frameSize);
      const pcm = new Int16Array(this.frameSize);
      let sq = 0;
      for (let i = 0; i < this.frameSize; i++) {
        const s = Math.max(-1, Math.min(1, slice[i]));
        sq += s * s;
        pcm[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      }
      const rms = Math.sqrt(sq / this.frameSize);
      this.port.postMessage({ pcm: pcm.buffer, rms, frameMs: ${frameMs} }, [pcm.buffer]);
    }
    return true;
  }
}
registerProcessor('voice-capture-processor', VoiceCaptureProcessor);
`
}
