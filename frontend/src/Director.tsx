/**
 * Voice-First Director Script Engine:
 * Parses inline stage cues ([focus:...], [animate:var a->b], [pause:interact], [step:N], [highlight:...], [open:...]),
 * speaks sentence-by-sentence via window.speechSynthesis using natural English voices (Premium / Enhanced / Siri),
 * highlights each word as it is spoken (boundary events with elapsed-time fallback),
 * restarts immediately on live voice/speed/pitch/volume changes, and supports Spacebar + sentence stepping.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Mic, MicOff, Pause, Play, SlidersHorizontal, Square, Volume2, VolumeX, X } from 'lucide-react'
import type { StageCue } from './StageUI'
import type { VoiceLiveController } from './useVoiceLive'
import {
  MISSED_SPEECH_MS,
  MIC_PHASE_META,
  SPEAKING_LEVEL_THRESHOLD,
  computeMeterBars,
  deriveMicPhase,
  deriveYouLine,
  getMicStatusLabel,
  isMuteShortcut,
} from './micState'

export type DirectorSegment = { text: string; cues: StageCue[] }
export type DirectorSentence = { text: string; cues: StageCue[] }
export type WordSpan = { text: string; start: number; end: number }
export type VoiceLike = { name: string; lang: string; voiceURI: string; localService?: boolean }

export type DirectorPrefs = {
  voiceURI: string
  rate: number
  pitch: number
  volume: number
  autoPlay: boolean
}

const PREFS_KEY = 'director.voice.v1'
const DEFAULT_PREFS: DirectorPrefs = {
  voiceURI: '',
  rate: 1.0,
  pitch: 1.0,
  volume: 1.0,
  autoPlay: false,
}

const QUICK_RATES = [1, 1.25, 1.5, 1.75]
const CHARS_PER_SEC_BASE = 14
const NATURAL_VOICE_HINT =
  'For a natural voice, download one in System Settings → Accessibility → Spoken Content → System voice → Manage Voices (e.g. Ava or Zoe, Premium).'

const CUE_RE = /\[(focus|animate|pause|step|highlight|open):([^\]]+)\]/g

const ABBREVIATIONS = new Set([
  'e.g.', 'i.e.', 'vs.', 'viz.', 'cf.', 'al.', 'approx.',
  'mr.', 'mrs.', 'ms.', 'dr.', 'prof.', 'sr.', 'jr.', 'st.',
  'eq.', 'fig.', 'no.', 'vol.', 'sec.', 'min.', 'max.', 'dept.',
  'a.m.', 'p.m.',
])

const MAY_END_SENTENCE_ABBR = new Set(['etc.'])

/** What the narrator says (and the caption shows): no Markdown, citations or display maths; inline maths as plain symbols. */
export function spoken(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$([^$\n]+)\$/g, (_, m: string) => m.replace(/\\(?:text|mathrm|mathbf)\{([^}]*)\}/g, '$1').replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}^_]/g, '').replace(/\s+/g, ' ').trim())
    .replace(/\(?\[\[[^\]]*\]\]\)?/g, '')
    .replace(/==([^=]+)==/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|\s)[*_]([^*_]+)[*_]/g, '$1$2')
    .replace(/^\s*(?:>|#{1,6}|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ')
    .trim()
}

export function parseDirectorScript(raw: string): DirectorSegment[] {
  const clean = spoken(raw)
  if (!clean) return []
  const segments: DirectorSegment[] = []
  let pos = 0
  let pending: StageCue[] = []
  let m: RegExpExecArray | null
  CUE_RE.lastIndex = 0
  while ((m = CUE_RE.exec(clean))) {
    const before = clean.slice(pos, m.index).trim()
    if (before) {
      segments.push({ text: before, cues: pending })
      pending = []
    }
    pending.push({ kind: m[1], arg: m[2].trim() })
    pos = m.index + m[0].length
  }
  const tail = clean.slice(pos).trim()
  if (tail || pending.length) segments.push({ text: tail, cues: pending })
  return segments
}

export function stripCues(raw: string): string {
  return raw.replace(CUE_RE, '').replace(/\s{2,}/g, ' ').trim()
}

function isNonSplittingDot(text: string, dotIdx: number): boolean {
  const prev = text[dotIdx - 1] ?? ''
  const next = text[dotIdx + 1] ?? ''
  // Decimal numbers such as 0.24 or 3.14
  if (/\d/.test(prev) && /\d/.test(next)) return true
  // Ellipsis internal dots
  if (next === '.') return true

  // Extract token immediately ending at this dot (including leading letters/dots/digits)
  let start = dotIdx
  while (start > 0 && /[A-Za-z0-9.]/.test(text[start - 1])) start--
  const token = text.slice(start, dotIdx + 1).toLowerCase()

  if (ABBREVIATIONS.has(token)) return true
  if (MAY_END_SENTENCE_ABBR.has(token)) {
    const rest = text.slice(dotIdx + 1).trimStart()
    // Keep "etc." inline when followed by lowercase/punctuation; split before a capitalized new sentence.
    return !(rest.length > 0 && /^[A-Z]/.test(rest))
  }
  // Single initial like "J." or dotted acronym like "U.S." / "Ph.D."
  if (/^[a-z]\.$/.test(token)) return true
  if (/^(?:[a-z]\.){2,}$/.test(token)) return true
  // Common suffix like "e.g." when preceded by punctuation
  const tail = token.split('.').slice(-3).join('.')
  if (ABBREVIATIONS.has(tail)) return true
  return false
}

/** Split plain text into sentences without splitting abbreviations (e.g., i.e., Dr.) or decimals (0.24). */
export function splitSentences(text: string): string[] {
  const src = text.trim()
  if (!src) return []
  const out: string[] = []
  let start = 0

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (ch !== '.' && ch !== '!' && ch !== '?') continue
    if (ch === '.' && isNonSplittingDot(src, i)) continue

    // Advance past consecutive end punctuation (e.g. "?!" or "...") and closing quotes/parens
    let end = i + 1
    while (end < src.length && (src[end] === '.' || src[end] === '!' || src[end] === '?')) end++
    while (end < src.length && /["'”’)\]]/.test(src[end])) end++

    // Split only if followed by whitespace (or end of text)
    if (end >= src.length || /\s/.test(src[end])) {
      const piece = src.slice(start, end).trim()
      if (piece) out.push(piece)
      while (end < src.length && /\s/.test(src[end])) end++
      start = end
      i = end - 1
    }
  }

  const tail = src.slice(start).trim()
  if (tail) out.push(tail)
  return out
}

/** Expand segments into sentence playback units, keeping each segment's cues attached to its first sentence. */
export function buildDirectorSentences(segments: readonly DirectorSegment[]): DirectorSentence[] {
  const out: DirectorSentence[] = []
  for (const seg of segments) {
    const parts = splitSentences(seg.text)
    if (!parts.length) {
      if (seg.cues.length) out.push({ text: '', cues: seg.cues })
      continue
    }
    parts.forEach((text, i) => {
      out.push({ text, cues: i === 0 ? seg.cues : [] })
    })
  }
  return out
}

/** Split a sentence into whitespace-delimited words preserving character offsets for boundary highlighting. */
export function tokenizeWords(text: string): WordSpan[] {
  const words: WordSpan[] = []
  const re = /\S+/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    words.push({ text: m[0], start: m.index, end: m.index + m[0].length })
  }
  return words
}

function wordIndexAt(words: readonly WordSpan[], charIdx: number): number {
  if (!words.length || charIdx < 0) return -1
  for (let i = 0; i < words.length; i++) {
    if (charIdx < words[i].end) return i
  }
  return words.length - 1
}

function wordStartAt(words: readonly WordSpan[], charIdx: number): number {
  const wi = wordIndexAt(words, Math.max(0, charIdx))
  return wi >= 0 ? words[wi].start : 0
}

function isEnglishVoice(v: VoiceLike): boolean {
  return /^en([-_]|$)/i.test(v.lang)
}

function voiceRank(name: string): number {
  const lower = name.toLowerCase()
  if (lower.includes('(premium)')) return 0
  if (lower.includes('(enhanced)')) return 1
  if (lower.includes('siri')) return 2
  const base = lower.replace(/\s*\(.*$/, '')
  if (CLEAR.includes(base)) return 3   // the plain voices that read clearly
  if (NOVELTY.includes(base)) return 5 // Apple's joke and effect voices: listed last, never the default
  return 4
}
const CLEAR = ['samantha', 'ava', 'zoe', 'allison', 'susan', 'tom', 'evan', 'nathan', 'joelle', 'noelle', 'daniel', 'serena', 'kate', 'oliver', 'karen', 'lee', 'moira', 'tessa', 'veena', 'isha', 'rishi']
const NOVELTY = ['albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'good news', 'jester', 'organ', 'superstar',
  'trinoids', 'whisper', 'wobble', 'zarvox', 'junior', 'ralph', 'kathy', 'fred', 'grandma', 'grandpa', 'rocko', 'sandy', 'shelley',
  'reed', 'eddy', 'flo', 'deranged', 'hysterical', 'pipe organ']

/** Filter to English voices and sort natural ones first: Premium, Enhanced, Siri, then the rest. */
export function rankEnglishVoices<T extends VoiceLike>(voices: readonly T[]): T[] {
  return voices
    .filter(isEnglishVoice)
    .slice()
    .sort((a, b) => {
      const ra = voiceRank(a.name)
      const rb = voiceRank(b.name)
      if (ra !== rb) return ra - rb
      return a.name.localeCompare(b.name)
    })
}

export function hasNaturalVoice(voices: readonly VoiceLike[]): boolean {
  return voices.some((v) => isEnglishVoice(v) && voiceRank(v.name) <= 1)
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function loadPrefs(): DirectorPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PREFS }
    const raw = window.localStorage.getItem(PREFS_KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw) as Partial<DirectorPrefs>
    return {
      voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : DEFAULT_PREFS.voiceURI,
      rate: typeof parsed.rate === 'number' && Number.isFinite(parsed.rate) ? clamp(parsed.rate, 0.6, 2.0) : DEFAULT_PREFS.rate,
      pitch: typeof parsed.pitch === 'number' && Number.isFinite(parsed.pitch) ? clamp(parsed.pitch, 0.8, 1.2) : DEFAULT_PREFS.pitch,
      volume: typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? clamp(parsed.volume, 0, 1) : DEFAULT_PREFS.volume,
      autoPlay: typeof parsed.autoPlay === 'boolean' ? parsed.autoPlay : DEFAULT_PREFS.autoPlay,
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function savePrefs(prefs: DirectorPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore storage quota or privacy-mode failures
  }
}

type SpeechRecResult = { results: { [k: number]: { [k: number]: { transcript: string } } } }
type SpeechRecInstance = {
  lang: string
  interimResults: boolean
  onresult: ((ev: SpeechRecResult) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
}
type SpeechRecCtor = new () => SpeechRecInstance

function getSpeechRecognition(): SpeechRecCtor | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor }
  return w.SpeechRecognition || w.webkitSpeechRecognition
}

export function DirectorBar({
  script,
  autoPlay = false,
  active = true,
  spacebarShortcut = true,
  liveVoice,
  onCue,
  onVoiceAsk,
}: {
  script: string
  autoPlay?: boolean
  active?: boolean
  spacebarShortcut?: boolean
  liveVoice?: VoiceLiveController | null
  onCue?: (cue: StageCue) => void
  onVoiceAsk?: (transcript: string) => void
}) {
  const sentences = useMemo(() => buildDirectorSentences(parseDirectorScript(script)), [script])
  const [prefs, setPrefs] = useState<DirectorPrefs>(() => loadPrefs())
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [idx, setIdx] = useState(0)
  const [activeChar, setActiveChar] = useState(-1)
  const [listening, setListening] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [speakingHold, setSpeakingHold] = useState(false)
  const [missedSpeech, setMissedSpeech] = useState(false)
  const [answeredFinal, setAnsweredFinal] = useState<string | null>(null)
  const [lastAttemptHadSpeech, setLastAttemptHadSpeech] = useState(false)

  const genRef = useRef(0)
  const speakingHoldRef = useRef<number | null>(null)
  const missedTimerRef = useRef<number | null>(null)
  const awaitingTranscriptRef = useRef(false)
  const prevFinalRef = useRef('')
  const prevPttRef = useRef(false)
  const finalAtPressRef = useRef<string | null | undefined>(undefined)
  const playingRef = useRef(false)
  const idxRef = useRef(0)
  const charOffsetRef = useRef(0) // word-start offset used when pausing or live-restarting
  const activeCharRef = useRef(-1)
  const timerRef = useRef<number | null>(null)
  const speakDelayRef = useRef<number | null>(null)
  const fallbackRef = useRef<number | null>(null)
  const watchdogRef = useRef<number | null>(null)
  const prefsRef = useRef(prefs)
  const mutedRef = useRef(muted)
  const voicesRef = useRef(voices)
  const sentencesRef = useRef(sentences)
  const onCueRef = useRef(onCue)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const gearRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => { prefsRef.current = prefs }, [prefs])
  useEffect(() => { mutedRef.current = muted }, [muted])
  useEffect(() => { voicesRef.current = voices }, [voices])
  useEffect(() => { sentencesRef.current = sentences }, [sentences])
  useEffect(() => { onCueRef.current = onCue }, [onCue])

  // Load English speechSynthesis voices (handles async voiceschanged loading)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    const refresh = () => {
      try {
        setVoices(rankEnglishVoices(synth.getVoices()))
      } catch {
        setVoices([])
      }
    }
    refresh()
    synth.addEventListener?.('voiceschanged', refresh)
    return () => {
      synth.removeEventListener?.('voiceschanged', refresh)
    }
  }, [])

  const selectedVoice = useMemo(() => {
    if (!voices.length) return undefined
    return voices.find((v) => v.voiceURI === prefs.voiceURI) ?? voices[0]
  }, [voices, prefs.voiceURI])

  const hasNatural = useMemo(() => hasNaturalVoice(voices), [voices])

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (speakDelayRef.current !== null) {
      window.clearTimeout(speakDelayRef.current)
      speakDelayRef.current = null
    }
    if (fallbackRef.current !== null) {
      window.clearInterval(fallbackRef.current)
      fallbackRef.current = null
    }
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current)
      watchdogRef.current = null
    }
  }, [])

  const cancelSpeech = useCallback(() => {
    genRef.current += 1
    clearTimers()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch { /* ignore */ }
    }
  }, [clearTimers])

  // Pause keeps idxRef and charOffsetRef so Resume continues from the current word.
  const pause = useCallback(() => {
    playingRef.current = false
    setPlaying(false)
    cancelSpeech()
  }, [cancelSpeech])

  // Full stop clears the saved word offset.
  const resetStop = useCallback(() => {
    playingRef.current = false
    setPlaying(false)
    charOffsetRef.current = 0
    activeCharRef.current = -1
    setActiveChar(-1)
    cancelSpeech()
  }, [cancelSpeech])

  const speakSentence = useCallback((targetIdx: number, fromChar: number, fireCues: boolean) => {
    const list = sentencesRef.current
    if (targetIdx >= list.length) {
      playingRef.current = false
      setPlaying(false)
      charOffsetRef.current = 0
      activeCharRef.current = -1
      setActiveChar(-1)
      return
    }

    cancelSpeech()
    const gen = genRef.current
    const sent = list[targetIdx]
    idxRef.current = targetIdx
    setIdx(targetIdx)
    playingRef.current = true
    setPlaying(true)

    if (fireCues) {
      for (const c of sent.cues) {
        onCueRef.current?.(c)
        if (c.kind === 'pause') {
          playingRef.current = false
          setPlaying(false)
          charOffsetRef.current = 0
          activeCharRef.current = -1
          setActiveChar(-1)
          return
        }
      }
    }

    const fullText = sent.text.trim()
    if (!fullText) {
      charOffsetRef.current = 0
      activeCharRef.current = -1
      setActiveChar(-1)
      timerRef.current = window.setTimeout(() => {
        if (gen !== genRef.current) return
        speakSentence(targetIdx + 1, 0, true)
      }, 450)
      return
    }

    const words = tokenizeWords(fullText)
    const safeOffset = clamp(wordStartAt(words, fromChar), 0, Math.max(0, fullText.length - 1))
    const remainder = fullText.slice(safeOffset)
    charOffsetRef.current = safeOffset
    activeCharRef.current = safeOffset
    setActiveChar(safeOffset)

    const p = prefsRef.current
    const effectiveRate = clamp(p.rate, 0.6, 2.0)
    const effectivePitch = clamp(p.pitch, 0.8, 1.2)
    const effectiveVolume = mutedRef.current ? 0 : clamp(p.volume, 0, 1)
    const expectedMs = Math.max(1500, (remainder.length / (CHARS_PER_SEC_BASE * effectiveRate)) * 1000)

    const advance = () => {
      if (gen !== genRef.current) return
      clearTimers()
      charOffsetRef.current = 0
      speakSentence(targetIdx + 1, 0, true)
    }

    const hasSynth = typeof window !== 'undefined' && 'speechSynthesis' in window
    if (!hasSynth) {
      // Fallback timing when speechSynthesis is unavailable
      const startedAt = Date.now()
      let lastWordIdx = wordIndexAt(words, safeOffset)
      fallbackRef.current = window.setInterval(() => {
        if (gen !== genRef.current) return
        const estChar = Math.min(fullText.length - 1, safeOffset + Math.floor(((Date.now() - startedAt) / 1000) * CHARS_PER_SEC_BASE * effectiveRate))
        const wi = wordIndexAt(words, estChar)
        if (wi !== lastWordIdx) {
          lastWordIdx = wi
          charOffsetRef.current = words[wi].start
          activeCharRef.current = estChar
          setActiveChar(estChar)
        }
      }, 80)
      timerRef.current = window.setTimeout(advance, expectedMs)
      return
    }

    const synth = window.speechSynthesis
    const u = new SpeechSynthesisUtterance(remainder)
    const avail = voicesRef.current
    const voice = avail.find((v) => v.voiceURI === p.voiceURI) ?? avail[0]
    if (voice) {
      u.voice = voice
      u.lang = voice.lang
    } else {
      u.lang = 'en-US'
    }
    u.rate = effectiveRate
    u.pitch = effectivePitch
    u.volume = effectiveVolume

    let sawBoundary = false
    let lastWordIdx = wordIndexAt(words, safeOffset)
    let startedAt = Date.now()

    const stopFallback = () => {
      if (fallbackRef.current !== null) {
        window.clearInterval(fallbackRef.current)
        fallbackRef.current = null
      }
    }

    const startFallback = () => {
      stopFallback()
      startedAt = Date.now()
      fallbackRef.current = window.setInterval(() => {
        if (gen !== genRef.current || sawBoundary) return
        const estChar = Math.min(
          fullText.length - 1,
          safeOffset + Math.floor(((Date.now() - startedAt) / 1000) * CHARS_PER_SEC_BASE * effectiveRate),
        )
        const wi = wordIndexAt(words, estChar)
        if (wi >= 0 && wi !== lastWordIdx) {
          lastWordIdx = wi
          charOffsetRef.current = words[wi].start
          activeCharRef.current = estChar
          setActiveChar(estChar)
        }
      }, 80)
    }

    u.onstart = () => {
      if (gen !== genRef.current) return
      startedAt = Date.now()
      if (!sawBoundary) startFallback()
    }

    u.onboundary = (ev: SpeechSynthesisEvent) => {
      if (gen !== genRef.current) return
      if (ev.name && ev.name !== 'word') return
      sawBoundary = true
      stopFallback()
      const globalChar = clamp(safeOffset + (ev.charIndex || 0), 0, Math.max(0, fullText.length - 1))
      const wi = wordIndexAt(words, globalChar)
      if (wi >= 0) {
        lastWordIdx = wi
        charOffsetRef.current = words[wi].start
      } else {
        charOffsetRef.current = globalChar
      }
      activeCharRef.current = globalChar
      setActiveChar(globalChar)
    }

    u.onend = () => {
      if (gen !== genRef.current) return
      advance()
    }

    u.onerror = () => {
      if (gen !== genRef.current) return
      advance()
    }

    // Watchdog for Chrome bug where long utterances silently stop without firing `end`.
    const armWatchdog = (delayMs: number) => {
      if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current)
      watchdogRef.current = window.setTimeout(() => {
        if (gen !== genRef.current) return
        const elapsed = Date.now() - startedAt
        if (!synth.speaking && !synth.pending) {
          advance()
        } else if (elapsed > expectedMs * 3 + 5000) {
          advance()
        } else {
          armWatchdog(1000)
        }
      }, delayMs)
    }

    startFallback()
    armWatchdog(expectedMs + 1000)

    const doSpeak = () => {
      if (gen !== genRef.current) return
      try {
        synth.speak(u)
      } catch {
        advance()
      }
    }

    // Calling speak() immediately after cancel() can drop utterances in Chrome; defer only when needed.
    if (synth.speaking || synth.pending) {
      speakDelayRef.current = window.setTimeout(doSpeak, 20)
    } else {
      doSpeak()
    }
  }, [cancelSpeech, clearTimers])

  const startFrom = useCallback((targetIdx: number, fromChar = 0, fireCues = true) => {
    const list = sentencesRef.current
    if (!list.length) return
    const safeIdx = targetIdx >= list.length ? 0 : Math.max(0, targetIdx)
    speakSentence(safeIdx, fromChar, fireCues)
  }, [speakSentence])

  const togglePlay = useCallback(() => {
    const list = sentencesRef.current
    if (!list.length) return
    if (playingRef.current) {
      pause()
    } else {
      const curIdx = idxRef.current
      const resumeOffset = charOffsetRef.current
      const hasResume = resumeOffset > 0 && curIdx < list.length
      if (hasResume) {
        startFrom(curIdx, resumeOffset, false)
      } else {
        startFrom(curIdx >= list.length ? 0 : curIdx, 0, true)
      }
    }
  }, [pause, startFrom])

  const updatePrefs = useCallback((patch: Partial<DirectorPrefs>) => {
    const next: DirectorPrefs = { ...prefsRef.current, ...patch }
    prefsRef.current = next
    setPrefs(next)
    savePrefs(next)
    if (patch.volume !== undefined && patch.volume > 0 && mutedRef.current) {
      mutedRef.current = false
      setMuted(false)
    }
    if (playingRef.current) {
      speakSentence(idxRef.current, charOffsetRef.current, false)
    }
  }, [speakSentence])

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    if (playingRef.current) {
      speakSentence(idxRef.current, charOffsetRef.current, false)
    }
  }, [speakSentence])

  // Reset on script change; auto-play if requested by prop or saved preference.
  useEffect(() => {
    resetStop()
    idxRef.current = 0
    setIdx(0)
    if ((autoPlay || prefsRef.current.autoPlay) && sentences.length) {
      startFrom(0, 0, true)
    }
    return () => {
      playingRef.current = false
      cancelSpeech()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script])

  // Pause Web-Speech narration whenever live voice mode takes over.
  const liveActive = !!liveVoice?.showBar
  useEffect(() => {
    if (liveActive) pause()
  }, [liveActive, pause])

  // Keyboard shortcut: M toggles mute in active Talk mode (never while typing in an input).
  const canMuteShortcut = Boolean(liveVoice?.active && liveVoice?.showBar && active)
  const toggleLiveMute = liveVoice?.toggleMute
  useEffect(() => {
    if (!canMuteShortcut || !toggleLiveMute) return
    const onKey = (e: KeyboardEvent) => {
      if (!isMuteShortcut(e)) return
      e.preventDefault()
      toggleLiveMute()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canMuteShortcut, toggleLiveMute])

  // Live speaking holdover so level meter & "You're speaking" don't flicker between syllables.
  const liveMuted = Boolean(liveVoice?.muted)
  const liveLevel = liveVoice?.audioLevel ?? 0
  const livePartial = liveVoice?.partial ?? ''
  const liveLastFinal = liveVoice?.lastFinal ?? ''
  const livePtt = Boolean(liveVoice?.pttActive)
  const liveState = liveVoice?.state ?? 'idle'
  const liveHasCaption = Boolean(liveVoice?.caption && liveVoice.caption.words.length > 0)
  const liveTeacherAnswering = Boolean(liveVoice?.liveTeacherActive || liveState === 'speaking' || liveHasCaption)

  useEffect(() => {
    if (!liveActive || liveMuted || liveState === 'speaking' || liveState === 'thinking' || liveState === 'loading') {
      if (speakingHoldRef.current !== null) {
        window.clearTimeout(speakingHoldRef.current)
        speakingHoldRef.current = null
      }
      setSpeakingHold(false)
      return
    }
    if (liveLevel >= SPEAKING_LEVEL_THRESHOLD || livePartial.trim().length > 0) {
      setSpeakingHold(true)
      setMissedSpeech(false)
      if (speakingHoldRef.current !== null) window.clearTimeout(speakingHoldRef.current)
      speakingHoldRef.current = window.setTimeout(() => {
        speakingHoldRef.current = null
        setSpeakingHold(false)
      }, 450)
    }
  }, [liveActive, liveMuted, liveState, liveLevel, livePartial])

  // Track when the teacher starts answering so "Heard: …" stays visible until the reply begins.
  useEffect(() => {
    if (!liveActive) {
      setAnsweredFinal(null)
      setMissedSpeech(false)
      setLastAttemptHadSpeech(false)
      awaitingTranscriptRef.current = false
      prevFinalRef.current = ''
      prevPttRef.current = false
      if (missedTimerRef.current !== null) {
        window.clearTimeout(missedTimerRef.current)
        missedTimerRef.current = null
      }
      return
    }
    if (liveLastFinal && liveLastFinal !== prevFinalRef.current) {
      prevFinalRef.current = liveLastFinal
      setAnsweredFinal(null)
      setMissedSpeech(false)
      awaitingTranscriptRef.current = false
      if (missedTimerRef.current !== null) {
        window.clearTimeout(missedTimerRef.current)
        missedTimerRef.current = null
      }
    }
    if (liveTeacherAnswering && liveLastFinal) {
      setAnsweredFinal(liveLastFinal)
      setMissedSpeech(false)
      awaitingTranscriptRef.current = false
      if (missedTimerRef.current !== null) {
        window.clearTimeout(missedTimerRef.current)
        missedTimerRef.current = null
      }
    }
  }, [liveActive, liveLastFinal, liveTeacherAnswering])

  // Detect a speech burst (or completed PTT press) with no transcript coming back -> gentle retry hint.
  useEffect(() => {
    const clearMissedTimer = () => {
      if (missedTimerRef.current !== null) {
        window.clearTimeout(missedTimerRef.current)
        missedTimerRef.current = null
      }
    }
    if (!liveActive || liveMuted || liveTeacherAnswering || liveState === 'thinking' || liveState === 'loading') {
      if (liveMuted) setMissedSpeech(false)
      awaitingTranscriptRef.current = false
      prevPttRef.current = livePtt
      clearMissedTimer()
      return
    }
    if (livePartial.trim().length > 0) {
      awaitingTranscriptRef.current = false
      setMissedSpeech(false)
      clearMissedTimer()
      prevPttRef.current = livePtt
      return
    }
    const pttPressed = !prevPttRef.current && livePtt
    const pttReleased = prevPttRef.current && !livePtt
    if (pttPressed) finalAtPressRef.current = liveLastFinal  // what had been heard before this press
    prevPttRef.current = livePtt
    if (liveLevel >= SPEAKING_LEVEL_THRESHOLD) {
      setLastAttemptHadSpeech(true)
      awaitingTranscriptRef.current = true
      clearMissedTimer()
      missedTimerRef.current = window.setTimeout(() => {
        missedTimerRef.current = null
        if (awaitingTranscriptRef.current) {
          awaitingTranscriptRef.current = false
          setMissedSpeech(true)
        }
      }, MISSED_SPEECH_MS)
    } else if (pttReleased && liveLastFinal === finalAtPressRef.current) {  // nothing new heard during this press
      setLastAttemptHadSpeech(true)
      awaitingTranscriptRef.current = true
      clearMissedTimer()
      missedTimerRef.current = window.setTimeout(() => {
        missedTimerRef.current = null
        if (awaitingTranscriptRef.current) {
          awaitingTranscriptRef.current = false
          setMissedSpeech(true)
        }
      }, MISSED_SPEECH_MS)
    } else if (lastAttemptHadSpeech && awaitingTranscriptRef.current && missedTimerRef.current === null) {
      missedTimerRef.current = window.setTimeout(() => {
        missedTimerRef.current = null
        if (awaitingTranscriptRef.current) {
          awaitingTranscriptRef.current = false
          setMissedSpeech(true)
        }
      }, MISSED_SPEECH_MS)
    }
  }, [liveActive, liveMuted, liveTeacherAnswering, liveState, livePartial, liveLevel, livePtt, liveLastFinal, lastAttemptHadSpeech])

  useEffect(() => () => {
    if (speakingHoldRef.current !== null) window.clearTimeout(speakingHoldRef.current)
    if (missedTimerRef.current !== null) window.clearTimeout(missedTimerRef.current)
  }, [])

  // Spacebar toggles play/pause only when Stage is active and not typing or interacting with controls.
  useEffect(() => {
    if (!active || !spacebarShortcut || liveActive) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if (
        e.code === 'Space' &&
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA' &&
        tag !== 'BUTTON' &&
        tag !== 'SELECT' &&
        !el?.isContentEditable
      ) {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, spacebarShortcut, liveActive, togglePlay])

  // Close settings popover on Escape or outside click.
  useEffect(() => {
    if (!settingsOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false)
    }
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (popoverRef.current?.contains(target) || gearRef.current?.contains(target)) return
      setSettingsOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown)
    }
  }, [settingsOpen])

  const toggleMic = () => {
    const SR = getSpeechRecognition()
    if (!SR) return
    pause()
    const rec = new SR()
    rec.lang = 'en-US'
    rec.interimResults = false
    setListening(true)
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript?.trim()
      setListening(false)
      if (text) onVoiceAsk?.(text)
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    try {
      rec.start()
    } catch {
      setListening(false)
    }
  }

  const total = Math.max(1, sentences.length)
  const safeIdx = Math.min(idx, Math.max(0, sentences.length - 1))
  const currentLine = sentences[safeIdx]?.text || stripCues(script)
  const words = useMemo(() => tokenizeWords(currentLine), [currentLine])
  const activeWordIdx = activeChar >= 0 ? wordIndexAt(words, activeChar) : -1
  const effectiveMuted = muted || prefs.volume === 0

  if (liveVoice && liveVoice.showBar) {
    const micPhase = deriveMicPhase({
      state: liveVoice.state,
      connected: liveVoice.connected,
      muted: liveVoice.muted,
      pttActive: liveVoice.pttActive,
      partial: liveVoice.partial,
      audioLevel: liveVoice.audioLevel,
      speakingHold,
    })
    const phaseMeta = MIC_PHASE_META[micPhase]
    const stateLabel = getMicStatusLabel(micPhase, liveVoice.pttActive)
    const meterBars = computeMeterBars(liveVoice.audioLevel, liveVoice.muted || micPhase === 'muted')
    const ringScale =
      micPhase === 'user_speaking'
        ? 1 + Math.min(0.32, Math.max(0.06, liveVoice.audioLevel * 0.34))
        : 1
    const cap = liveVoice.caption
    const visibleFinal =
      liveVoice.lastFinal && liveVoice.lastFinal !== answeredFinal && !liveTeacherAnswering
        ? liveVoice.lastFinal
        : ''
    const youLine = deriveYouLine({
      phase: micPhase,
      pttActive: liveVoice.pttActive,
      partial: liveVoice.partial,
      visibleFinal,
      missedSpeech,
    })

    const micCaption =
      micPhase === 'muted'
        ? 'Mic off'
        : micPhase === 'user_speaking'
          ? 'Speaking'
          : micPhase === 'teacher_speaking'
            ? 'Mic open'
            : micPhase === 'thinking'
              ? 'Thinking'
              : micPhase === 'connecting'
                ? 'Connecting'
                : micPhase === 'loading'
                  ? 'Loading'
                  : 'Listening'

    return (
      <div
        className={`director-bar director-live is-${liveVoice.state} is-phase-${micPhase}`}
        data-testid="voice-live-bar"
        data-mic-phase={micPhase}
      >
        <div className="vl-mic-wrap">
          <button
            type="button"
            className={`vl-mic-btn is-${micPhase}${liveVoice.muted ? ' is-muted' : ''}${micPhase === 'listening' ? ' is-listening' : ''}`}
            style={{ '--vl-scale': String(ringScale) } as React.CSSProperties}
            onClick={liveVoice.active ? liveVoice.toggleMute : liveVoice.stopVoice}
            title={liveVoice.active ? phaseMeta.ariaAction : 'Stop'}
            aria-label={liveVoice.active ? phaseMeta.ariaAction : 'Stop voice session'}
            aria-pressed={liveVoice.muted}
            data-testid="voice-mute-btn"
          >
            {phaseMeta.showSpinner ? (
              <Loader2 size={22} className="vl-spinner" aria-hidden="true" />
            ) : micPhase === 'muted' ? (
              <MicOff size={22} aria-hidden="true" />
            ) : (
              <Mic size={22} aria-hidden="true" />
            )}
          </button>
          <span className={`vl-mic-label is-${micPhase}`} data-testid="voice-mic-label">
            {micCaption}
          </span>
        </div>

        <div className="dir-caption vl-caption">
          <div className="vl-status-row">
            <span
              className={`vl-pill is-${liveVoice.state} is-phase-${micPhase}${liveVoice.muted ? ' is-muted' : ''}`}
              data-testid="voice-state-pill"
              aria-live="polite"
            >
              <span className="vl-pill-dot" aria-hidden="true" />
              {stateLabel}
            </span>

            {phaseMeta.showMeter && (
              <span className="vl-meter" aria-hidden="true" data-testid="voice-level-meter">
                {meterBars.map((h, i) => (
                  <span key={i} className="vl-meter-bar" style={{ transform: `scaleY(${h})` }} />
                ))}
              </span>
            )}

            {micPhase === 'teacher_speaking' && (
              <span className="vl-open-hint" data-testid="voice-open-hint">
                <Mic size={10} aria-hidden="true" /> mic open
              </span>
            )}

            {liveVoice.state === 'speaking' && (
              <button
                type="button"
                className="vl-stop-speaking"
                onClick={liveVoice.interrupt}
                title="Interrupt teacher"
              >
                <Square aria-hidden="true" size={10} /> Interrupt
              </button>
            )}

            {liveVoice.active && (
              <span className="vl-kbd-hint" title="Press M to toggle mute">
                <kbd>M</kbd> {liveVoice.muted ? 'unmute' : 'mute'}
              </span>
            )}
          </div>

          {liveVoice.error && (
            <div className="vl-error" role="alert" data-testid="voice-error">
              <span>{liveVoice.error}</span>
              <button
                type="button"
                className="vl-error-dismiss"
                onClick={liveVoice.dismissError}
                aria-label="Dismiss voice error"
              >
                <X aria-hidden="true" size={13} />
              </button>
            </div>
          )}

          {!liveVoice.error && cap && cap.words.length > 0 && (
            <p className="dir-line" data-testid="voice-caption">
              {cap.words.map((w, i) => {
                const cls =
                  cap.wordIndex >= 0
                    ? i === cap.wordIndex
                      ? 'dir-word is-now'
                      : i < cap.wordIndex
                        ? 'dir-word is-done'
                        : 'dir-word'
                    : 'dir-word'
                return (
                  <span key={`${cap.id}-${i}`}>
                    <span className={cls}>{w.w}</span>
                    {i < cap.words.length - 1 ? ' ' : ''}
                  </span>
                )
              })}
            </p>
          )}

          {!liveVoice.error && !(youLine.kind === 'hint' && cap) && (
            <p
              className={`vl-you-line vl-transcript is-${youLine.kind}`}
              data-testid="voice-you-line"
              aria-live={youLine.kind === 'partial' || youLine.kind === 'final' ? 'polite' : 'off'}
            >
              {youLine.kind === 'partial' && (
                <>
                  <span className="vl-you-tag">You</span>{' '}
                  <em data-testid="voice-transcript">{youLine.text}</em>
                </>
              )}
              {youLine.kind === 'final' && (
                <>
                  <span className="vl-you-tag">Heard:</span>{' '}
                  <span data-testid="voice-transcript">{youLine.text}</span>
                </>
              )}
              {youLine.kind === 'missed' && (
                <span className="vl-you-missed" data-testid="voice-transcript">{youLine.text}</span>
              )}
              {youLine.kind === 'hint' && (
                <span className="vl-you-hint">{youLine.text}</span>
              )}
            </p>
          )}
        </div>

        <div className="dir-controls">
          {QUICK_RATES.map((r) => (
            <button
              key={r}
              type="button"
              className={`dir-rate${Math.abs(liveVoice.prefs.rate - r) < 0.001 ? ' is-on' : ''}`}
              onClick={() => liveVoice.updatePrefs({ rate: r })}
              title={`Speed ${r}×`}
            >
              {r}×
            </button>
          ))}
          <button
            ref={gearRef}
            type="button"
            className={`dir-icon${settingsOpen ? ' is-on' : ''}`}
            onClick={() => setSettingsOpen((o) => !o)}
            title="Voice settings"
            aria-label="Voice settings"
            aria-expanded={settingsOpen}
            data-testid="voice-settings-btn"
          >
            <SlidersHorizontal aria-hidden="true" size={14} />
          </button>
          <button
            type="button"
            className="vl-end-btn"
            onClick={liveVoice.stopVoice}
            data-testid="voice-end-btn"
          >
            End
          </button>
        </div>

        {settingsOpen && (
          <div ref={popoverRef} className="dir-popover" role="dialog" aria-label="Live voice settings" data-testid="voice-settings-popover">
            <div className="dir-pop-row">
              <label htmlFor="vl-model-select" className="dir-pop-label">Voice model</label>
              <select
                id="vl-model-select"
                className="dir-pop-select"
                value={liveVoice.prefs.tts ?? liveVoice.activeModel ?? ''}
                onChange={(e) => liveVoice.updatePrefs({ tts: e.target.value || null })}
              >
                {liveVoice.models.length === 0 ? (
                  <option value={liveVoice.activeModel ?? ''}>
                    {liveVoice.activeModel || 'Loading models…'}
                  </option>
                ) : (
                  liveVoice.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="dir-pop-row">
              <label htmlFor="vl-voice-select" className="dir-pop-label">Voice</label>
              <select
                id="vl-voice-select"
                className="dir-pop-select"
                value={liveVoice.prefs.voice ?? ''}
                onChange={(e) => liveVoice.updatePrefs({ voice: e.target.value || null })}
              >
                {liveVoice.voices.length === 0 ? (
                  <option value="">Default voice</option>
                ) : (
                  liveVoice.voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="dir-pop-row">
              <div className="dir-pop-head">
                <label htmlFor="vl-rate-range" className="dir-pop-label">Speed</label>
                <span className="dir-pop-val">{liveVoice.prefs.rate.toFixed(2).replace(/\.?0+$/, '')}×</span>
              </div>
              <input
                id="vl-rate-range"
                type="range"
                min={0.6}
                max={2.0}
                step={0.05}
                value={liveVoice.prefs.rate}
                onChange={(e) => liveVoice.updatePrefs({ rate: Number(e.target.value) })}
              />
            </div>

            <p className="dir-pop-hint">
              Hands-free mode stays open while you listen. Speak over your teacher to pause and redirect.
            </p>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="director-bar">
      <button type="button" className="dir-play" onClick={togglePlay} title="Play / Pause Director (Space)" aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause aria-hidden="true" size={14} /> : <Play aria-hidden="true" size={14} />}
      </button>
      {sentences.length > 1 && (
        <div className="dir-steppers">
          <button
            type="button"
            className="dir-icon"
            disabled={safeIdx <= 0}
            onClick={() => startFrom(safeIdx - 1, 0, true)}
            title="Previous sentence"
            aria-label="Previous sentence"
          >
            <ChevronLeft aria-hidden="true" size={14} />
          </button>
          <button
            type="button"
            className="dir-icon"
            disabled={safeIdx >= sentences.length - 1}
            onClick={() => startFrom(safeIdx + 1, 0, true)}
            title="Next sentence"
            aria-label="Next sentence"
          >
            <ChevronRight aria-hidden="true" size={14} />
          </button>
        </div>
      )}
      <div className="dir-caption">
        <span className="dir-badge">
          sentence {safeIdx + 1}/{total}
        </span>
        <p className="dir-line">
          {currentLine ? (
            words.map((w, i) => {
              const cls =
                activeWordIdx >= 0
                  ? i === activeWordIdx
                    ? 'dir-word is-now'
                    : i < activeWordIdx
                      ? 'dir-word is-done'
                      : 'dir-word'
                  : 'dir-word'
              return (
                <span key={`${safeIdx}-${w.start}`}>
                  <span className={cls}>{w.text}</span>
                  {i < words.length - 1 ? ' ' : ''}
                </span>
              )
            })
          ) : (
            'Press Space to hear stage narration.'
          )}
        </p>
      </div>
      <div className="dir-controls">
        {QUICK_RATES.map((r) => (
          <button
            key={r}
            type="button"
            className={`dir-rate${Math.abs(prefs.rate - r) < 0.001 ? ' is-on' : ''}`}
            onClick={() => updatePrefs({ rate: r })}
            title={`Speed ${r}×`}
          >
            {r}×
          </button>
        ))}
        <button
          type="button"
          className="dir-icon"
          onClick={toggleMute}
          title={effectiveMuted ? 'Unmute' : 'Mute'}
          aria-label={effectiveMuted ? 'Unmute' : 'Mute'}
        >
          {effectiveMuted ? <VolumeX aria-hidden="true" size={15} /> : <Volume2 aria-hidden="true" size={15} />}
        </button>
        <button
          ref={gearRef}
          type="button"
          className={`dir-icon${settingsOpen ? ' is-on' : ''}`}
          onClick={() => setSettingsOpen((o) => !o)}
          title="Voice settings"
          aria-label="Voice settings"
          aria-expanded={settingsOpen}
        >
          <SlidersHorizontal aria-hidden="true" size={14} />
        </button>
        <button
          type="button"
          className={`dir-icon${listening ? ' is-live' : ''}`}
          onClick={toggleMic}
          title="Interrupt & ask by voice"
          aria-label="Interrupt and ask by voice"
        >
          {listening ? <MicOff aria-hidden="true" size={15} /> : <Mic aria-hidden="true" size={15} />}
        </button>
      </div>

      {settingsOpen && (
        <div ref={popoverRef} className="dir-popover" role="dialog" aria-label="Voice settings">
          <div className="dir-pop-row">
            <label htmlFor="dir-voice-select" className="dir-pop-label">Voice</label>
            <select
              id="dir-voice-select"
              className="dir-pop-select"
              value={selectedVoice?.voiceURI ?? ''}
              onChange={(e) => updatePrefs({ voiceURI: e.target.value })}
            >
              {voices.length === 0 ? (
                <option value="">System default</option>
              ) : (
                voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
          </div>

          {!hasNatural && (
            <p className="dir-pop-hint">{NATURAL_VOICE_HINT}</p>
          )}

          <div className="dir-pop-row">
            <div className="dir-pop-head">
              <label htmlFor="dir-rate-range" className="dir-pop-label">Speed</label>
              <span className="dir-pop-val">{prefs.rate.toFixed(2).replace(/\.?0+$/, '')}×</span>
            </div>
            <input
              id="dir-rate-range"
              type="range"
              min={0.6}
              max={2.0}
              step={0.05}
              value={prefs.rate}
              onChange={(e) => updatePrefs({ rate: Number(e.target.value) })}
            />
          </div>

          <div className="dir-pop-row">
            <div className="dir-pop-head">
              <label htmlFor="dir-pitch-range" className="dir-pop-label">Pitch</label>
              <span className="dir-pop-val">{prefs.pitch.toFixed(2)}</span>
            </div>
            <input
              id="dir-pitch-range"
              type="range"
              min={0.8}
              max={1.2}
              step={0.05}
              value={prefs.pitch}
              onChange={(e) => updatePrefs({ pitch: Number(e.target.value) })}
            />
          </div>

          <div className="dir-pop-row">
            <div className="dir-pop-head">
              <label htmlFor="dir-vol-range" className="dir-pop-label">Volume</label>
              <span className="dir-pop-val">{Math.round(prefs.volume * 100)}%</span>
            </div>
            <input
              id="dir-vol-range"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={prefs.volume}
              onChange={(e) => updatePrefs({ volume: Number(e.target.value) })}
            />
          </div>

          <label className="dir-pop-check">
            <input
              type="checkbox"
              checked={prefs.autoPlay}
              onChange={(e) => updatePrefs({ autoPlay: e.target.checked })}
            />
            <span>Auto-play new lessons</span>
          </label>
        </div>
      )}
    </div>
  )
}
