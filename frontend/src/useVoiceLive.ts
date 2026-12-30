/** Queue card (1830 fire): the mic-denied hint names WHERE to allow the mic,
 *  not just "in your browser" - the address-bar lock icon is the actual
 *  place, so a stranger can self-serve in one look. Pure copy, exported for
 *  tests. */
export const MIC_DENIED_HINT =
  "Microphone access was denied. Allow mic access from the lock icon in your browser address bar, then try the mic again."

/**
 * React hook managing a live voice tutor session over WebSocket (`docs/voice-live-protocol.md`).
 * Supports:
 * - Hands-free Voice mode (open mic + AudioWorklet 16 kHz PCM16 + adaptive energy barge-in VAD)
 * - Hold-Space push-to-talk when Voice mode is off
 * - Gapless AudioContext clip queue (`say`) + instant `backchannel`
 * - Word-level caption timing synced against AudioContext time
 * - Stage cues fired right when the next `say` clip begins
 * - Live `teacher_text` streaming + server reload on `turn_end`
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { StageCue } from './StageUI'
import {
  buildVoiceWsUrl,
  clampRate,
  computeClipSchedule,
  computeRmsEnvelope,
  createCaptureWorkletSource,
  createVadState,
  decodePcm16Base64,
  estimateWordTimings,
  spokenRevealEnd,
  findWordIndexAtTime,
  isEchoTranscript,
  loadVoicePrefs,
  parseServerMessage,
  resetVadTrigger,
  saveVoicePrefs,
  shouldIgnoreStopped,
  stepVad,
  VOICE_CAPTURE_SAMPLE_RATE,
  VOICE_FRAME_MS,
  type VoiceClientMessage,
  type VoiceLivePrefs,
  type VoiceLiveState,
  type VoiceModelOption,
  type VoiceOption,
  type VoiceSpeechSignals,
  type VoiceWordTiming,
} from './voiceLive'

export type VoiceCaption = {
  id: number
  text: string
  words: VoiceWordTiming[]
  wordIndex: number
}

type QueuedClip = {
  id: number
  text: string
  words: VoiceWordTiming[]
  startAt: number
  endAt: number
  rmsEnv: Float32Array
  envBinSec: number
  source: AudioBufferSourceNode
}

export type UseVoiceLiveOptions = {
  docId: number
  onCue?: (cue: StageCue) => void
  onTurnEnd?: () => void | Promise<void>
}

export type VoiceLiveController = {
  active: boolean
  pttActive: boolean
  /** True while full voice mode is on OR a push-to-talk turn/reply/error is visible. */
  showBar: boolean
  connected: boolean
  ready: boolean
  state: VoiceLiveState
  muted: boolean
  error: string | null
  models: VoiceModelOption[]
  voices: VoiceOption[]
  activeModel: string | null
  prefs: VoiceLivePrefs
  partial: string
  lastFinal: string
  lastSignals: VoiceSpeechSignals | null
  liveTeacherText: string | null
  liveTeacherActive: boolean
  caption: VoiceCaption | null
  audioLevel: number
  startVoice: () => Promise<void>
  stopVoice: () => void
  toggleVoice: () => void
  startPtt: () => Promise<void>
  stopPtt: () => void
  toggleMute: () => void
  interrupt: () => void
  sendText: (text: string) => boolean
  updatePrefs: (patch: Partial<VoiceLivePrefs>) => void
  dismissError: () => void
}

export function useVoiceLive({ docId, onCue, onTurnEnd }: UseVoiceLiveOptions): VoiceLiveController {
  const [active, setActive] = useState(false)
  const [pttActive, setPttActive] = useState(false)
  const [pttTurnVisible, setPttTurnVisible] = useState(false)
  const [connected, setConnected] = useState(false)
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<VoiceLiveState>('idle')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [models, setModels] = useState<VoiceModelOption[]>([])
  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [activeModel, setActiveModel] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<VoiceLivePrefs>(() => loadVoicePrefs())
  const [partial, setPartial] = useState('')
  const [lastFinal, setLastFinal] = useState('')
  const [lastSignals, setLastSignals] = useState<VoiceSpeechSignals | null>(null)
  const [liveTeacherText, setLiveTeacherText] = useState<string | null>(null)
  const [liveTeacherActive, setLiveTeacherActive] = useState(false)
  const [caption, setCaption] = useState<VoiceCaption | null>(null)
  const [audioLevel, setAudioLevel] = useState(0)

  const docIdRef = useRef(docId)
  const onCueRef = useRef(onCue)
  const onTurnEndRef = useRef(onTurnEnd)
  const activeRef = useRef(false)
  const pttActiveRef = useRef(false)
  const pttTurnVisibleRef = useRef(false)
  const mutedRef = useRef(false)
  const stateRef = useRef<VoiceLiveState>('idle')
  const prefsRef = useRef(prefs)
  const wsRef = useRef<WebSocket | null>(null)
  const wsOpenPromiseRef = useRef<Promise<boolean> | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const playbackGainRef = useRef<GainNode | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const workletNodeRef = useRef<AudioWorkletNode | null>(null)
  const micSinkRef = useRef<GainNode | null>(null)
  const workletUrlRef = useRef<string | null>(null)
  const vadRef = useRef(createVadState())
  const bargeInCandidateRef = useRef(false)
  const activeTurnIdRef = useRef(0)
  const recentSpokenRef = useRef<string[]>([])
  const queuedClipsRef = useRef<QueuedClip[]>([])
  const backchannelSourceRef = useRef<AudioBufferSourceNode | null>(null)
  const pendingCuesRef = useRef<StageCue[]>([])
  const cueTimersRef = useRef<number[]>([])
  const nextPlayTimeRef = useRef(0)
  const playbackGenRef = useRef(0)
  const rafRef = useRef<number | null>(null)
  const lastCaptionWordRef = useRef<{ id: number; idx: number }>({ id: -1, idx: -2 })
  const lastLevelAtRef = useRef(0)
  const liveTextRef = useRef<string | null>(null)
  // The Stage shows the teacher's text only as far as the voice has got: a sentence appears when it starts playing.
  const revealRef = useRef(0)
  const revealNormRef = useRef(0)
  const turnDoneRef = useRef(false)
  const scheduledRevealRef = useRef(0)
  const sawErrorRef = useRef(false)
  const manualCloseRef = useRef(false)
  const closeAfterPlaybackRef = useRef(false)
  const sessionGenRef = useRef(0)
  const turnGenRef = useRef(0)  // bumped whenever a new teacher turn (or session) begins
  /** Forget everything about the current teacher turn: its text, how much is shown, its echo history. */
  const resetTurnRefs = () => {
    turnGenRef.current += 1
    liveTextRef.current = null
    revealRef.current = 0
    revealNormRef.current = 0
    scheduledRevealRef.current = 0
    turnDoneRef.current = false
    recentSpokenRef.current = []
    bargeInCandidateRef.current = false
  }
  /** A newer teacher turn started: anything still playing or shown from the previous one goes. */
  const beginTurnRef = useRef((_id: number) => {})
  const beginTurn = (id: number) => beginTurnRef.current(id)
  /** The turn is over and the voice has finished: show everything, then swap in the saved message. */
  const finishTurnRef = useRef(async () => {})
  finishTurnRef.current = async () => {
    turnDoneRef.current = false
    const gen = turnGenRef.current
    const hadText = liveTextRef.current !== null
    if (hadText) setLiveTeacherText(liveTextRef.current)
    try {
      if (hadText) await onTurnEndRef.current?.()
    } finally {
      if (gen === turnGenRef.current) {  // a newer turn may have started while the messages reloaded
        liveTextRef.current = null
        setLiveTeacherText(null)
      }
    }
  }

  useEffect(() => { docIdRef.current = docId }, [docId])
  useEffect(() => { onCueRef.current = onCue }, [onCue])
  useEffect(() => { onTurnEndRef.current = onTurnEnd }, [onTurnEnd])
  useEffect(() => { prefsRef.current = prefs }, [prefs])
  useEffect(() => { pttTurnVisibleRef.current = pttTurnVisible }, [pttTurnVisible])

  const setPlaybackGain = useCallback((target: number) => {
    const gain = playbackGainRef.current
    const ctx = audioCtxRef.current
    if (!gain || !ctx) return
    try {
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setTargetAtTime(target, ctx.currentTime, 0.04)
    } catch {
      gain.gain.value = target
    }
  }, [])

  const getPlaybackOutputRms = useCallback((): number => {
    const ctx = audioCtxRef.current
    const clips = queuedClipsRef.current
    if (!ctx || clips.length === 0) return 0
    const now = ctx.currentTime
    for (const clip of clips) {
      if (now >= clip.startAt - 0.02 && now <= clip.endAt + 0.08) {
        if (!clip.rmsEnv.length) return 0
        const idx = Math.max(0, Math.min(clip.rmsEnv.length - 1, Math.floor((now - clip.startAt) / clip.envBinSec)))
        const gainVal = playbackGainRef.current?.gain.value ?? 1
        return clip.rmsEnv[idx] * gainVal
      }
    }
    return 0
  }, [])

  const sendJson = useCallback((msg: VoiceClientMessage): boolean => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    try {
      ws.send(JSON.stringify(msg))
      return true
    } catch {
      return false
    }
  }, [])

  const clearCueTimers = useCallback(() => {
    for (const tid of cueTimersRef.current) {
      window.clearTimeout(tid)
    }
    cueTimersRef.current = []
  }, [])

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const stopBackchannel = useCallback(() => {
    const src = backchannelSourceRef.current
    backchannelSourceRef.current = null
    if (src) {
      try { src.stop() } catch { /* already ended */ }
      try { src.disconnect() } catch { /* ignore */ }
    }
  }, [])

  const stopPlayback = useCallback((dropPendingCues = true) => {
    playbackGenRef.current += 1
    bargeInCandidateRef.current = false
    setPlaybackGain(1.0)
    clearCueTimers()
    stopRaf()
    stopBackchannel()
    const clips = queuedClipsRef.current
    queuedClipsRef.current = []
    for (const clip of clips) {
      try { clip.source.onended = null; clip.source.stop() } catch { /* already ended */ }
      try { clip.source.disconnect() } catch { /* ignore */ }
    }
    nextPlayTimeRef.current = 0
    if (dropPendingCues) pendingCuesRef.current = []
    lastCaptionWordRef.current = { id: -1, idx: -2 }
    setCaption(null)
  }, [clearCueTimers, setPlaybackGain, stopBackchannel, stopRaf])

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const created = new Ctor()
      created.onstatechange = () => {
        if (created.state === 'suspended' && (activeRef.current || pttActiveRef.current)) {
          void created.resume().catch(() => {})
        }
      }
      audioCtxRef.current = created
      playbackGainRef.current = null
    }
    const ctx = audioCtxRef.current
    if (!playbackGainRef.current) {
      const gain = ctx.createGain()
      gain.gain.value = 1.0
      gain.connect(ctx.destination)
      playbackGainRef.current = gain
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    return ctx
  }, [])

  const stopMicCapture = useCallback(() => {
    if (workletNodeRef.current) {
      try { workletNodeRef.current.port.onmessage = null } catch { /* ignore */ }
      try { workletNodeRef.current.disconnect() } catch { /* ignore */ }
      workletNodeRef.current = null
    }
    if (micSourceRef.current) {
      try { micSourceRef.current.disconnect() } catch { /* ignore */ }
      micSourceRef.current = null
    }
    if (micSinkRef.current) {
      try { micSinkRef.current.disconnect() } catch { /* ignore */ }
      micSinkRef.current = null
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        try { track.stop() } catch { /* ignore */ }
      }
      micStreamRef.current = null
    }
    if (workletUrlRef.current) {
      URL.revokeObjectURL(workletUrlRef.current)
      workletUrlRef.current = null
    }
    setAudioLevel(0)
  }, [])

  const closeSocket = useCallback(() => {
    const ws = wsRef.current
    wsRef.current = null
    wsOpenPromiseRef.current = null
    if (ws) {
      manualCloseRef.current = true
      try {
        ws.onopen = null
        ws.onmessage = null
        ws.onerror = null
        ws.onclose = null
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close()
        }
      } catch { /* ignore */ }
    }
    setConnected(false)
    setReady(false)
  }, [])

  beginTurnRef.current = (id: number) => {
    const hadPrevious = activeTurnIdRef.current > 0 && (liveTextRef.current !== null || queuedClipsRef.current.length > 0)
    if (hadPrevious) stopPlayback(true)
    resetTurnRefs()
    activeTurnIdRef.current = id
    if (hadPrevious) setLiveTeacherText(null)
  }

  const teardownAll = useCallback((clearError = false) => {
    sessionGenRef.current += 1
    activeRef.current = false
    pttActiveRef.current = false
    closeAfterPlaybackRef.current = false
    mutedRef.current = false
    stateRef.current = 'idle'
    resetTurnRefs()
    activeTurnIdRef.current = 0
    stopMicCapture()
    stopPlayback(true)
    closeSocket()
    setActive(false)
    setPttActive(false)
    setPttTurnVisible(false)
    setMuted(false)
    setState('idle')
    setPartial('')
    setLiveTeacherText(null)
    setLiveTeacherActive(false)
    if (clearError) {
      sawErrorRef.current = false
      setError(null)
    }
  }, [closeSocket, stopMicCapture, stopPlayback])

  const startCaptionLoop = useCallback(() => {
    if (rafRef.current !== null) return
    const tick = () => {
      const ctx = audioCtxRef.current
      const clips = queuedClipsRef.current
      if (!ctx || clips.length === 0) {
        rafRef.current = null
        return
      }
      const now = ctx.currentTime
      // Find the clip currently playing (or the next one about to start within 50ms).
      let current: QueuedClip | null = null
      for (const clip of clips) {
        if (now >= clip.startAt - 0.02 && now <= clip.endAt + 0.08) {
          current = clip
          break
        }
      }
      if (!current && clips[0] && now < clips[0].startAt) {
        current = clips[0]
      }
      if (current) {
        const elapsed = Math.max(0, now - current.startAt)
        const wi = findWordIndexAtTime(current.words, elapsed)
        const prev = lastCaptionWordRef.current
        if (prev.id !== current.id || prev.idx !== wi) {
          lastCaptionWordRef.current = { id: current.id, idx: wi }
          setCaption({ id: current.id, text: current.text, words: current.words, wordIndex: wi })
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [])

  const fireCues = useCallback((cues: StageCue[], delayMs: number, gen: number) => {
    if (!cues.length) return
    if (delayMs <= 4) {
      if (gen !== playbackGenRef.current) return
      for (const c of cues) onCueRef.current?.(c)
      return
    }
    const tid = window.setTimeout(() => {
      if (gen !== playbackGenRef.current) return
      for (const c of cues) onCueRef.current?.(c)
    }, delayMs)
    cueTimersRef.current.push(tid)
  }, [])

  const scheduleBackchannel = useCallback((audioB64: string, sampleRate: number) => {
    const ctx = ensureAudioContext()
    if (!ctx) return
    const samples = decodePcm16Base64(audioB64)
    if (!samples.length) return
    stopBackchannel()
    const buf = ctx.createBuffer(1, samples.length, sampleRate)
    buf.copyToChannel(samples, 0)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(ctx.destination)
    src.onended = () => {
      if (backchannelSourceRef.current === src) backchannelSourceRef.current = null
    }
    backchannelSourceRef.current = src
    try { src.start() } catch { /* ignore */ }
  }, [ensureAudioContext, stopBackchannel])

  const scheduleSayClip = useCallback((msg: {
    id: number
    text: string
    audio: string
    sampleRate: number
    words: VoiceWordTiming[]
  }) => {
    const ctx = ensureAudioContext()
    if (!ctx) return
    const samples = decodePcm16Base64(msg.audio)
    if (!samples.length) return

    const buf = ctx.createBuffer(1, samples.length, msg.sampleRate)
    buf.copyToChannel(samples, 0)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(playbackGainRef.current ?? ctx.destination)

    const { startAt, endAt } = computeClipSchedule(ctx.currentTime, nextPlayTimeRef.current, buf.duration)
    nextPlayTimeRef.current = endAt

    const envBinSec = 0.05
    const rmsEnv = computeRmsEnvelope(samples, msg.sampleRate, envBinSec)
    const words = msg.words.length > 0 ? msg.words : estimateWordTimings(msg.text, buf.duration)
    const clip: QueuedClip = { id: msg.id, text: msg.text, words, startAt, endAt, rmsEnv, envBinSec, source: src }
    queuedClipsRef.current.push(clip)
    recentSpokenRef.current.push(msg.text)
    if (recentSpokenRef.current.length > 8) recentSpokenRef.current.shift()

    const gen = playbackGenRef.current
    const attachedCues = pendingCuesRef.current.splice(0)
    const delayMs = Math.max(0, (startAt - ctx.currentTime) * 1000)
    const md = liveTextRef.current
    // A sentence that can't be found in the text reveals nothing new: the next one (or the turn's end) catches up.
    const match = md ? spokenRevealEnd(md, msg.text, revealNormRef.current) : null
    if (match) {
      revealNormRef.current = match.next
      scheduledRevealRef.current = Math.max(scheduledRevealRef.current, match.reveal)
      const revealNow = () => {
        if (gen !== playbackGenRef.current || liveTextRef.current === null) return
        revealRef.current = Math.max(revealRef.current, match.reveal)
        setLiveTeacherText(liveTextRef.current.slice(0, revealRef.current))
      }
      if (delayMs <= 10) revealNow()
      else cueTimersRef.current.push(window.setTimeout(revealNow, delayMs))
    }
    if (attachedCues.length > 0) {
      fireCues(attachedCues, delayMs, gen)
    }

    // Stop any backchannel as soon as the real sentence starts.
    if (backchannelSourceRef.current) {
      if (delayMs <= 10) stopBackchannel()
      else {
        const tid = window.setTimeout(() => {
          if (gen === playbackGenRef.current) stopBackchannel()
        }, delayMs)
        cueTimersRef.current.push(tid)
      }
    }

    src.onended = () => {
      if (gen !== playbackGenRef.current) return
      queuedClipsRef.current = queuedClipsRef.current.filter((c) => c !== clip)
      try { src.disconnect() } catch { /* ignore */ }
      if (queuedClipsRef.current.length === 0) {
        stopRaf()
        nextPlayTimeRef.current = 0
        bargeInCandidateRef.current = false
        setPlaybackGain(1.0)
        vadRef.current = resetVadTrigger(vadRef.current)
        if (turnDoneRef.current) {
          void finishTurnRef.current()
          sendJson({ type: 'playback_end', turn_id: activeTurnIdRef.current })
          if (activeRef.current) {
            stateRef.current = 'listening'
            setState('listening')
          }
        }
        if (closeAfterPlaybackRef.current && !activeRef.current && !pttActiveRef.current) {
          closeAfterPlaybackRef.current = false
          setPttTurnVisible(false)
          closeSocket()
          setState('idle')
          stateRef.current = 'idle'
        }
      }
    }

    try {
      src.start(startAt)
    } catch {
      queuedClipsRef.current = queuedClipsRef.current.filter((c) => c !== clip)
      return
    }

    if (queuedClipsRef.current.length === 1) {
      lastCaptionWordRef.current = { id: clip.id, idx: -1 }
      setCaption({ id: clip.id, text: clip.text, words: clip.words, wordIndex: -1 })
    }
    startCaptionLoop()
  }, [closeSocket, ensureAudioContext, fireCues, sendJson, setPlaybackGain, startCaptionLoop, stopBackchannel, stopRaf])

  const interrupt = useCallback(() => {
    stopPlayback(true)
    vadRef.current = resetVadTrigger(vadRef.current)
    sendJson({ type: 'interrupt' })
    if (activeRef.current || pttTurnVisibleRef.current) {
      stateRef.current = 'listening'
      setState('listening')
    }
  }, [sendJson, stopPlayback])

  const handleServerMessage = useCallback((raw: string) => {
    const msg = parseServerMessage(raw)
    if (!msg) return

    switch (msg.type) {
      case 'ready':
        setReady(true)
        setActiveModel(msg.tts || null)
        setModels(msg.models)
        setVoices(msg.voices)
        setPrefs((prev) => {
          const next: VoiceLivePrefs = {
            voice: prev.voice && msg.voices.some((v) => v.id === prev.voice) ? prev.voice : prev.voice ?? (msg.voices[0]?.id ?? null),
            tts: prev.tts && msg.models.some((m) => m.id === prev.tts) ? prev.tts : msg.tts || prev.tts || (msg.models[0]?.id ?? null),
            rate: prev.rate,
          }
          prefsRef.current = next
          return next
        })
        if (stateRef.current === 'loading') {
          stateRef.current = 'listening'
          setState('listening')
        }
        return

      case 'state':
        // Do not drop visual/local state out of 'speaking' while clips are still queued and playing.
        if (msg.state === 'listening' && queuedClipsRef.current.length > 0) return
        stateRef.current = msg.state
        setState(msg.state)
        if (msg.state !== 'speaking' && queuedClipsRef.current.length === 0) {
          bargeInCandidateRef.current = false
          setPlaybackGain(1.0)
          vadRef.current = resetVadTrigger(vadRef.current)
        }
        return

      case 'partial': {
        const teacherPlaying = stateRef.current === 'speaking' || queuedClipsRef.current.length > 0
        if (teacherPlaying && isEchoTranscript(msg.text, recentSpokenRef.current)) {
          return
        }
        setPartial(msg.text)
        if (msg.text && teacherPlaying && bargeInCandidateRef.current) {
          // Confirmed real student speech over playback: sustained energy + non-echo partial.
          stopPlayback(true)
          vadRef.current = resetVadTrigger(vadRef.current)
          sendJson({ type: 'interrupt' })
          stateRef.current = 'listening'
          setState('listening')
          return
        }
        if (msg.text && queuedClipsRef.current.length === 0) setCaption(null)
        return
      }

      case 'final':
        setPartial('')
        setLastFinal(msg.text)
        setLastSignals(msg.signals ?? null)
        if (queuedClipsRef.current.length === 0) setCaption(null)
        return

      case 'backchannel':
        scheduleBackchannel(msg.audio, msg.sampleRate)
        return

      case 'teacher_text': {
        if (msg.turn_id !== undefined && msg.turn_id > activeTurnIdRef.current) {
          beginTurn(msg.turn_id)
        }
        if (liveTextRef.current === null) { revealRef.current = 0; revealNormRef.current = 0; scheduledRevealRef.current = 0; turnDoneRef.current = false }
        const next = (liveTextRef.current ?? '') + msg.delta
        liveTextRef.current = next
        setLiveTeacherText(next.slice(0, revealRef.current))
        setLiveTeacherActive(true)
        if (!activeRef.current && pttActiveRef.current === false) {
          setPttTurnVisible(true)
        }
        return
      }

      case 'say':
        if (msg.turn_id !== undefined && msg.turn_id > activeTurnIdRef.current) {
          beginTurn(msg.turn_id)
        }
        stateRef.current = 'speaking'
        setState('speaking')
        scheduleSayClip(msg)
        return

      case 'cue':
        pendingCuesRef.current.push({ kind: msg.kind, arg: msg.arg })
        return

      case 'turn_end': {
        setLiveTeacherActive(false)
        // Flush any remaining cues that weren't followed by a `say` clip.
        if (pendingCuesRef.current.length > 0) {
          const remaining = pendingCuesRef.current.splice(0)
          const ctx = audioCtxRef.current
          const lastClip = queuedClipsRef.current[queuedClipsRef.current.length - 1]
          const delayMs = ctx && lastClip ? Math.max(0, (lastClip.endAt - ctx.currentTime) * 1000) : 0
          fireCues(remaining, delayMs, playbackGenRef.current)
        }
        if (queuedClipsRef.current.length > 0) {
          // Audio is still playing: stay in 'speaking' until the last clip ends (then emit playback_end).
          turnDoneRef.current = true
          if (!activeRef.current && !pttActiveRef.current) {
            closeAfterPlaybackRef.current = true
          }
          return
        }
        void finishTurnRef.current()
        sendJson({ type: 'playback_end', turn_id: activeTurnIdRef.current })

        if (activeRef.current) {
          stateRef.current = 'listening'
          setState('listening')
        } else if (!pttActiveRef.current) {
          setPttTurnVisible(false)
          closeSocket()
          stateRef.current = 'idle'
          setState('idle')
        }
        return
      }

      case 'stopped':
        if (shouldIgnoreStopped(msg.turn_id, activeTurnIdRef.current)) return
        stopPlayback(true)
        setLiveTeacherActive(false)
        void finishTurnRef.current()
        if (activeRef.current) {
          stateRef.current = 'listening'
          setState('listening')
        }
        return

      case 'error':
        sawErrorRef.current = true
        setError(msg.message)
        if (activeRef.current || pttTurnVisibleRef.current) {
          setState(queuedClipsRef.current.length > 0 ? 'speaking' : 'listening')
        } else {
          setPttTurnVisible(true)
          setState('idle')
        }
        return
    }
  }, [closeSocket, fireCues, scheduleBackchannel, scheduleSayClip, sendJson, setPlaybackGain, stopPlayback])

  const openSocket = useCallback((): Promise<boolean> => {
    const existing = wsRef.current
    if (existing && existing.readyState === WebSocket.OPEN) {
      return Promise.resolve(true)
    }
    if (existing && existing.readyState === WebSocket.CONNECTING && wsOpenPromiseRef.current) {
      return wsOpenPromiseRef.current
    }

    manualCloseRef.current = false
    sawErrorRef.current = false
    closeAfterPlaybackRef.current = false
    setError(null)
    stateRef.current = 'loading'
    setState('loading')

    const url = buildVoiceWsUrl(docIdRef.current)
    const ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'
    wsRef.current = ws

    const promise = new Promise<boolean>((resolve) => {
      let settled = false
      const settle = (ok: boolean) => {
        if (settled) return
        settled = true
        resolve(ok)
      }

      ws.onopen = () => {
        if (wsRef.current !== ws) {
          settle(false)
          return
        }
        setConnected(true)
        resetTurnRefs()
        activeTurnIdRef.current = 0  // the server numbers turns from 0 in every session
        const p = prefsRef.current
        sendJson({ type: 'hello', voice: p.voice, tts: p.tts, rate: clampRate(p.rate) })
        if (mutedRef.current) sendJson({ type: 'mute', on: true })
        settle(true)
      }

      ws.onmessage = (ev) => {
        if (wsRef.current !== ws) return
        if (typeof ev.data === 'string') {
          handleServerMessage(ev.data)
        }
      }

      ws.onerror = () => {
        if (wsRef.current !== ws) return
        if (!sawErrorRef.current) {
          sawErrorRef.current = true
          setError('Could not connect to the voice service. Is the backend running?')
        }
        settle(false)
      }

      ws.onclose = () => {
        if (wsRef.current !== ws) {
          settle(false)
          return
        }
        wsRef.current = null
        wsOpenPromiseRef.current = null
        setConnected(false)
        setReady(false)
        stopMicCapture()
        if (!manualCloseRef.current && (activeRef.current || pttActiveRef.current) && !sawErrorRef.current) {
          setError('Voice connection closed.')
        }
        activeRef.current = false
        pttActiveRef.current = false
        setActive(false)
        setPttActive(false)
        if (!sawErrorRef.current) {
          stateRef.current = 'idle'
          setState('idle')
        }
        settle(false)
      }
    })

    wsOpenPromiseRef.current = promise
    return promise
  }, [handleServerMessage, sendJson, stopMicCapture])

  const startMicCapture = useCallback(async (myGen: number): Promise<boolean> => {
    if (micStreamRef.current && workletNodeRef.current) return true
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone capture is not supported in this browser.')
      return false
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
    } catch {
      setError(MIC_DENIED_HINT)
      return false
    }

    if (myGen !== sessionGenRef.current) {
      stream.getTracks().forEach((t) => t.stop())
      return false
    }

    const ctx = ensureAudioContext()
    if (!ctx || !ctx.audioWorklet) {
      stream.getTracks().forEach((t) => t.stop())
      setError('AudioWorklet is not supported in this browser.')
      return false
    }

    micStreamRef.current = stream
    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        if (activeRef.current && micStreamRef.current === stream) {
          setError('Microphone stopped unexpectedly. Tap End and Talk to reconnect.')
        }
      }
    }
    const workletSrc = createCaptureWorkletSource(VOICE_CAPTURE_SAMPLE_RATE, VOICE_FRAME_MS)
    const blobUrl = URL.createObjectURL(new Blob([workletSrc], { type: 'application/javascript' }))
    workletUrlRef.current = blobUrl

    try {
      await ctx.audioWorklet.addModule(blobUrl)
    } catch {
      stopMicCapture()
      setError('Could not initialize microphone audio processor.')
      return false
    }

    if (myGen !== sessionGenRef.current) {
      stopMicCapture()
      return false
    }

    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'voice-capture-processor')
    const sink = ctx.createGain()
    sink.gain.value = 0

    vadRef.current = createVadState()

    node.port.onmessage = (ev) => {
      const data = ev.data as { pcm?: ArrayBuffer; rms?: number; frameMs?: number } | undefined
      if (!data?.pcm) return
      if (mutedRef.current) {
        setAudioLevel(0)
        return
      }
      const ws = wsRef.current
      if (!ws || ws.readyState !== WebSocket.OPEN) return

      const rms = typeof data.rms === 'number' ? data.rms : 0
      const frameMs = typeof data.frameMs === 'number' ? data.frameMs : VOICE_FRAME_MS

      // Throttle visual audio meter updates (~16 Hz)
      const nowMs = performance.now()
      if (nowMs - lastLevelAtRef.current > 60) {
        lastLevelAtRef.current = nowMs
        setAudioLevel(Math.min(1, rms * 10))
      }

      const teacherSpeaking =
        stateRef.current === 'speaking' || queuedClipsRef.current.length > 0
      const playbackRms = teacherSpeaking ? getPlaybackOutputRms() : 0
      const vadRes = stepVad(vadRef.current, rms, frameMs, teacherSpeaking, { playbackRms })
      vadRef.current = vadRes.state

      if (vadRes.bargeIn && teacherSpeaking) {
        // Duck playback while waiting for a non-echo STT partial to confirm real barge-in.
        bargeInCandidateRef.current = true
        setPlaybackGain(0.25)
      } else if (!vadRes.state.speaking && bargeInCandidateRef.current) {
        // Speech energy subsided without a confirming non-echo partial: restore playback smoothly.
        bargeInCandidateRef.current = false
        setPlaybackGain(1.0)
      }

      try {
        ws.send(data.pcm)
      } catch {
        // Ignore send errors on closing socket
      }
    }

    source.connect(node)
    node.connect(sink)
    sink.connect(ctx.destination)

    micSourceRef.current = source
    workletNodeRef.current = node
    micSinkRef.current = sink
    return true
  }, [ensureAudioContext, getPlaybackOutputRms, setPlaybackGain, stopMicCapture])

  const startVoice = useCallback(async () => {
    if (activeRef.current) return
    const myGen = ++sessionGenRef.current
    activeRef.current = true
    pttActiveRef.current = false
    mutedRef.current = false
    closeAfterPlaybackRef.current = false
    setActive(true)
    setPttActive(false)
    setPttTurnVisible(false)
    setMuted(false)
    setPartial('')
    setError(null)
    sawErrorRef.current = false

    ensureAudioContext()
    const [wsOk, micOk] = await Promise.all([openSocket(), startMicCapture(myGen)])
    if (myGen !== sessionGenRef.current) return
    if (!wsOk || !micOk) {
      if (!micOk) {
        activeRef.current = false
        setActive(false)
        closeSocket()
        stopMicCapture()
        stateRef.current = 'idle'
        setState('idle')
      } else if (!wsOk) {
        activeRef.current = false
        setActive(false)
        stopMicCapture()
      }
    }
  }, [closeSocket, ensureAudioContext, openSocket, startMicCapture, stopMicCapture])

  const stopVoice = useCallback(() => {
    teardownAll(true)
  }, [teardownAll])

  const toggleVoice = useCallback(() => {
    if (activeRef.current) stopVoice()
    else void startVoice()
  }, [startVoice, stopVoice])

  const startPtt = useCallback(async () => {
    if (activeRef.current || pttActiveRef.current) return
    const myGen = ++sessionGenRef.current
    pttActiveRef.current = true
    mutedRef.current = false
    closeAfterPlaybackRef.current = false
    setPttActive(true)
    setPttTurnVisible(true)
    setMuted(false)
    setPartial('')
    setError(null)
    sawErrorRef.current = false

    ensureAudioContext()
    const [wsOk, micOk] = await Promise.all([openSocket(), startMicCapture(myGen)])
    if (myGen !== sessionGenRef.current || !pttActiveRef.current) {
      // User already released Space while connecting/acquiring mic.
      stopMicCapture()
      if (wsOk) sendJson({ type: 'mute', on: true })
      if (!wsOk) {
        setPttActive(false)
        if (!sawErrorRef.current) setPttTurnVisible(false)
      }
      return
    }
    if (!wsOk || !micOk) {
      pttActiveRef.current = false
      setPttActive(false)
      stopMicCapture()
      if (!wsOk) closeSocket()
      return
    }
    sendJson({ type: 'mute', on: false })
  }, [closeSocket, ensureAudioContext, openSocket, sendJson, startMicCapture, stopMicCapture])

  const stopPtt = useCallback(() => {
    if (!pttActiveRef.current) return
    pttActiveRef.current = false
    setPttActive(false)
    stopMicCapture()
    sendJson({ type: 'mute', on: true })
    // If nothing is streaming or thinking yet, stay ready for the server's `final` / `teacher_text` / `turn_end`.
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      // Wait for server state updates (`final` -> `thinking` -> `speaking` -> `turn_end`).
      if (stateRef.current === 'loading') return
    } else if (!sawErrorRef.current) {
      setPttTurnVisible(false)
    }
  }, [sendJson, stopMicCapture])

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    if (!next) {
      ensureAudioContext()
      vadRef.current = resetVadTrigger(vadRef.current)
    } else {
      bargeInCandidateRef.current = false
      setPlaybackGain(1.0)
      setAudioLevel(0)
    }
    sendJson({ type: 'mute', on: next })
  }, [ensureAudioContext, sendJson, setPlaybackGain])

  const sendText = useCallback((text: string): boolean => {
    const clean = text.trim()
    if (!clean) return false
    const ok = sendJson({ type: 'text', text: clean })
    if (ok) {
      setPartial('')
      setLastFinal(clean)
      stateRef.current = 'thinking'
      setState('thinking')
    }
    return ok
  }, [sendJson])

  const updatePrefs = useCallback((patch: Partial<VoiceLivePrefs>) => {
    const next: VoiceLivePrefs = {
      voice: patch.voice !== undefined ? patch.voice : prefsRef.current.voice,
      tts: patch.tts !== undefined ? patch.tts : prefsRef.current.tts,
      rate: patch.rate !== undefined ? clampRate(patch.rate) : prefsRef.current.rate,
    }
    prefsRef.current = next
    setPrefs(next)
    saveVoicePrefs(next)
    sendJson({ type: 'settings', voice: next.voice, tts: next.tts, rate: next.rate })
  }, [sendJson])

  const dismissError = useCallback(() => {
    sawErrorRef.current = false
    setError(null)
    if (!activeRef.current && !pttActiveRef.current && !liveTeacherActive && queuedClipsRef.current.length === 0) {
      setPttTurnVisible(false)
    }
  }, [liveTeacherActive])

  // Tear down cleanly when switching chapters.
  const prevDocIdRef = useRef(docId)
  useEffect(() => {
    if (prevDocIdRef.current !== docId) {
      prevDocIdRef.current = docId
      if (activeRef.current || pttActiveRef.current || wsRef.current) {
        teardownAll(true)
      }
    }
  }, [docId, teardownAll])

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      teardownAll(false)
      const ctx = audioCtxRef.current
      audioCtxRef.current = null
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => {})
      }
    }
  }, [teardownAll])

  return {
    active,
    pttActive,
    showBar: active || pttActive || pttTurnVisible || error !== null,
    connected,
    ready,
    state,
    muted,
    error,
    models,
    voices,
    activeModel,
    prefs,
    partial,
    lastFinal,
    lastSignals,
    liveTeacherText,
    liveTeacherActive,
    caption,
    audioLevel,
    startVoice,
    stopVoice,
    toggleVoice,
    startPtt,
    stopPtt,
    toggleMute,
    interrupt,
    sendText,
    updatePrefs,
    dismissError,
  }
}
