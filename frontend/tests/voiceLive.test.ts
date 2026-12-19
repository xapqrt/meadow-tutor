import { describe, expect, it } from 'vitest'
import {
  buildVoiceWsUrl,
  computeClipSchedule,
  computeRmsEnergy,
  createCaptureWorkletSource,
  createVadState,
  decodePcm16Base64,
  downsampleTo16k,
  encodePcm16Base64,
  estimateWordTimings,
  findWordIndexAtTime,
  floatToPcm16,
  loadVoicePrefs,
  parseServerMessage,
  pcm16ToFloat32,
  resetVadTrigger,
  saveVoicePrefs,
  stepVad,
  VOICE_LIVE_PREFS_KEY,
} from '../src/voiceLive'

describe('voiceLive PCM16 & downsampling', () => {
  it('encodes, base64-roundtrips, and decodes PCM16 little-endian audio', () => {
    const input = new Float32Array([-1, -0.5, 0, 0.25, 0.75, 1])
    const pcm = floatToPcm16(input)
    expect(pcm[0]).toBe(-32768)
    expect(pcm[2]).toBe(0)
    expect(pcm[5]).toBe(32767)

    const b64 = encodePcm16Base64(pcm)
    const back = decodePcm16Base64(b64)
    expect(back.length).toBe(input.length)
    for (let i = 0; i < input.length; i++) {
      expect(Math.abs(back[i] - input[i])).toBeLessThan(0.001)
    }

    const fromInt = pcm16ToFloat32(pcm)
    expect(Math.abs(fromInt[1] - -0.5)).toBeLessThan(0.001)
  })

  it('clamps out-of-range float samples and ignores empty base64', () => {
    const pcm = floatToPcm16(new Float32Array([-2.5, 3.2]))
    expect(Array.from(pcm)).toEqual([-32768, 32767])
    expect(decodePcm16Base64('').length).toBe(0)
  })

  it('downsamples 48 kHz audio to 16 kHz cleanly', () => {
    const input = new Float32Array(4800) // 100 ms at 48 kHz
    for (let i = 0; i < input.length; i++) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5
    }
    const out = downsampleTo16k(input, 48000, 16000)
    expect(out.length).toBe(1600)
    const rmsIn = computeRmsEnergy(input)
    const rmsOut = computeRmsEnergy(out)
    expect(Math.abs(rmsIn - rmsOut)).toBeLessThan(0.03)
  })

  it('copies without altering when already at 16 kHz and handles empty buffers', () => {
    const same = new Float32Array([0.1, -0.2, 0.3])
    const out = downsampleTo16k(same, 16000, 16000)
    expect(out).not.toBe(same)
    expect(Array.from(out)).toEqual(Array.from(same))
    expect(downsampleTo16k(new Float32Array(0), 48000).length).toBe(0)
  })
})

describe('voiceLive adaptive VAD state machine', () => {
  it('triggers barge-in once after ~260 ms of sustained speech while teacher speaks', () => {
    let vad = createVadState(0.005)
    let bargeIns = 0
    for (let i = 0; i < 6; i++) {
      const res = stepVad(vad, 0.08, 40, true) // 240 ms
      vad = res.state
      if (res.bargeIn) bargeIns++
    }
    expect(bargeIns).toBe(0)

    const hit = stepVad(vad, 0.08, 40, true) // 280 ms
    vad = hit.state
    expect(hit.bargeIn).toBe(true)
    expect(hit.isSpeech).toBe(true)

    // Subsequent speech frames in the same utterance must not re-fire.
    const again = stepVad(vad, 0.09, 40, true)
    expect(again.bargeIn).toBe(false)
  })

  it('does not trigger barge-in on quiet noise or when teacher is silent', () => {
    let vad = createVadState(0.01)
    for (let i = 0; i < 15; i++) {
      const res = stepVad(vad, 0.012, 40, true)
      vad = res.state
      expect(res.bargeIn).toBe(false)
    }

    let silentTeacher = createVadState(0.004)
    for (let i = 0; i < 10; i++) {
      const res = stepVad(silentTeacher, 0.12, 40, false)
      silentTeacher = res.state
      expect(res.bargeIn).toBe(false)
    }
  })

  it('adapts threshold to ambient noise floor and resets after hangover silence', () => {
    let vad = createVadState(0.004)
    const initialThreshold = stepVad(vad, 0.004, 40, false).threshold
    // Raise noise floor gently with steady sub-threshold ambient hum.
    for (let i = 0; i < 40; i++) {
      vad = stepVad(vad, 0.014, 40, false).state
    }
    expect(vad.noiseFloor).toBeGreaterThan(0.004)
    expect(stepVad(vad, 0.014, 40, false).threshold).toBeGreaterThan(initialThreshold)

    // Trigger and then drop to silence past hangoverMs.
    let s = createVadState(0.004)
    for (let i = 0; i < 8; i++) s = stepVad(s, 0.09, 40, true).state
    expect(s.triggered).toBe(true)
    for (let i = 0; i < 7; i++) s = stepVad(s, 0.002, 40, true).state
    expect(s.speaking).toBe(false)
    expect(s.triggered).toBe(false)

    const reset = resetVadTrigger({ ...s, activeMs: 300, speaking: true, triggered: true })
    expect(reset.triggered).toBe(false)
    expect(reset.activeMs).toBe(0)
  })
})

describe('voiceLive word highlighting & scheduling', () => {
  it('finds active word index accurately including pre-start and inter-word gaps', () => {
    const words = [
      { w: 'Equilibrium', start: 0.05, end: 0.5 },
      { w: 'shifts', start: 0.56, end: 0.9 },
      { w: 'right.', start: 0.95, end: 1.3 },
    ]
    expect(findWordIndexAtTime(words, -0.1)).toBe(-1)
    expect(findWordIndexAtTime(words, 0.02)).toBe(-1)
    expect(findWordIndexAtTime(words, 0.05)).toBe(0)
    expect(findWordIndexAtTime(words, 0.52)).toBe(0) // gap keeps previous word
    expect(findWordIndexAtTime(words, 0.6)).toBe(1)
    expect(findWordIndexAtTime(words, 1.0)).toBe(2)
    expect(findWordIndexAtTime(words, 2.0)).toBe(2)
    expect(findWordIndexAtTime([], 0.5)).toBe(-1)
  })

  it('estimates word timings proportionally across clip duration', () => {
    const words = estimateWordTimings('a longerword ok', 1.5)
    expect(words.length).toBe(3)
    expect(words[0].start).toBe(0)
    expect(words[2].end).toBeCloseTo(1.5, 5)
    expect(words[1].end - words[1].start).toBeGreaterThan(words[0].end - words[0].start)
  })

  it('schedules clips gaplessly back to back', () => {
    const first = computeClipSchedule(10.0, 0, 1.2, 0.02)
    expect(first.startAt).toBeCloseTo(10.02, 5)
    expect(first.endAt).toBeCloseTo(11.22, 5)

    const second = computeClipSchedule(10.1, first.endAt, 0.8, 0.02)
    expect(second.startAt).toBeCloseTo(11.22, 5)
    expect(second.endAt).toBeCloseTo(12.02, 5)

    // If audio clock passed previous endAt, reschedule slightly ahead of now.
    const late = computeClipSchedule(15.0, second.endAt, 0.5, 0.02)
    expect(late.startAt).toBeCloseTo(15.02, 5)
    expect(late.endAt).toBeCloseTo(15.52, 5)
  })
})

describe('voiceLive protocol parsing, prefs & URL', () => {
  it('parses all documented server message types', () => {
    expect(
      parseServerMessage(
        JSON.stringify({
          type: 'ready',
          tts: 'kokoro',
          voices: [{ id: 'af_heart', label: 'Heart' }],
          models: [{ id: 'kokoro', label: 'Kokoro' }],
        }),
      ),
    ).toEqual({
      type: 'ready',
      tts: 'kokoro',
      voices: [{ id: 'af_heart', label: 'Heart' }],
      models: [{ id: 'kokoro', label: 'Kokoro' }],
    })

    expect(parseServerMessage(JSON.stringify({ type: 'state', state: 'speaking' }))).toEqual({
      type: 'state',
      state: 'speaking',
    })
    expect(parseServerMessage(JSON.stringify({ type: 'partial', text: 'So when' }))).toEqual({
      type: 'partial',
      text: 'So when',
    })
    expect(
      parseServerMessage(
        JSON.stringify({
          type: 'final',
          text: 'When temperature rises',
          signals: { pause_before_s: 1.4, fillers: 1, words_per_min: 112 },
        }),
      ),
    ).toEqual({
      type: 'final',
      text: 'When temperature rises',
      signals: { pause_before_s: 1.4, fillers: 1, words_per_min: 112 },
    })
    expect(
      parseServerMessage(JSON.stringify({ type: 'backchannel', audio: 'AAAA', sampleRate: 24000 })),
    ).toEqual({ type: 'backchannel', audio: 'AAAA', sampleRate: 24000 })
    expect(
      parseServerMessage(JSON.stringify({ type: 'teacher_text', delta: 'Good catch!' })),
    ).toEqual({ type: 'teacher_text', delta: 'Good catch!' })
    expect(
      parseServerMessage(
        JSON.stringify({
          type: 'say',
          id: 7,
          text: 'Equilibrium shifts.',
          audio: 'AAAA',
          sampleRate: 24000,
          words: [{ w: 'Equilibrium', start: 0, end: 0.48 }],
        }),
      ),
    ).toEqual({
      type: 'say',
      id: 7,
      text: 'Equilibrium shifts.',
      audio: 'AAAA',
      sampleRate: 24000,
      words: [{ w: 'Equilibrium', start: 0, end: 0.48 }],
    })
    expect(parseServerMessage(JSON.stringify({ type: 'cue', kind: 'open', arg: 'radar' }))).toEqual({
      type: 'cue',
      kind: 'open',
      arg: 'radar',
    })
    expect(parseServerMessage(JSON.stringify({ type: 'turn_end' }))).toEqual({ type: 'turn_end' })
    expect(parseServerMessage(JSON.stringify({ type: 'stopped' }))).toEqual({ type: 'stopped' })
    expect(
      parseServerMessage(JSON.stringify({ type: 'error', message: "Voice isn't set up yet" })),
    ).toEqual({ type: 'error', message: "Voice isn't set up yet" })
  })

  it('rejects invalid JSON, unknown types, and invalid enums', () => {
    expect(parseServerMessage('')).toBeNull()
    expect(parseServerMessage('{not json')).toBeNull()
    expect(parseServerMessage(JSON.stringify({ type: 'bogus' }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ type: 'state', state: 'flying' }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ type: 'cue', kind: 'jump', arg: 'x' }))).toBeNull()
    expect(parseServerMessage(JSON.stringify({ type: 'say', audio: 123 }))).toBeNull()
  })

  it('persists prefs safely in storage and builds ws/wss URLs', () => {
    const map = new Map<string, string>()
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
    }
    saveVoicePrefs({ voice: 'af_bella', tts: 'kokoro', rate: 1.25 }, store)
    expect(map.has(VOICE_LIVE_PREFS_KEY)).toBe(true)
    expect(loadVoicePrefs(store)).toEqual({ voice: 'af_bella', tts: 'kokoro', rate: 1.25 })

    // Out-of-range rate clamps safely.
    saveVoicePrefs({ voice: null, tts: null, rate: 9 }, store)
    expect(loadVoicePrefs(store).rate).toBe(2.0)

    // Throwing storage never crashes.
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(() => saveVoicePrefs({ voice: 'a', tts: 'b', rate: 1 }, broken)).not.toThrow()
    expect(loadVoicePrefs(broken)).toEqual({ voice: null, tts: null, rate: 1.0 })

    expect(buildVoiceWsUrl(42, { protocol: 'http:', host: '127.0.0.1:8787' })).toBe(
      'ws://127.0.0.1:8787/api/voice/live?doc=42',
    )
    expect(buildVoiceWsUrl(7, { protocol: 'https:', host: 'tutor.local' })).toBe(
      'wss://tutor.local/api/voice/live?doc=7',
    )
  })

  it('generates a valid AudioWorklet processor source string', () => {
    const src = createCaptureWorkletSource(16000, 40)
    expect(src).toContain('class VoiceCaptureProcessor extends AudioWorkletProcessor')
    expect(src).toContain("registerProcessor('voice-capture-processor'")
    expect(src).toContain('this.frameSize = 640')
  })
})
