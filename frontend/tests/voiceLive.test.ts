import { describe, expect, it } from 'vitest'
import {
  spokenRevealEnd,
  buildVoiceWsUrl,
  computeClipSchedule,
  computeRmsEnergy,
  computeRmsEnvelope,
  createCaptureWorkletSource,
  createVadState,
  decodePcm16Base64,
  downsampleTo16k,
  encodePcm16Base64,
  estimateWordTimings,
  findWordIndexAtTime,
  floatToPcm16,
  isEchoTranscript,
  loadVoicePrefs,
  parseServerMessage,
  pcm16ToFloat32,
  resetVadTrigger,
  saveVoicePrefs,
  shouldIgnoreStopped,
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
  it('triggers barge-in once after ~500 ms of sustained speech while teacher speaks', () => {
    let vad = createVadState(0.005)
    let bargeIns = 0
    for (let i = 0; i < 12; i++) {
      const res = stepVad(vad, 0.08, 40, true) // 480 ms
      vad = res.state
      if (res.bargeIn) bargeIns++
    }
    expect(bargeIns).toBe(0)

    const hit = stepVad(vad, 0.08, 40, true) // 520 ms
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

    // Trigger (>= 500 ms) and then drop to silence past hangoverMs.
    let s = createVadState(0.004)
    for (let i = 0; i < 13; i++) s = stepVad(s, 0.09, 40, true).state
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

describe('voice-synced Stage text', () => {
  const md = 'At equilibrium, $K_c$ stays constant [[35:2]].\n\n```ui\nreturn <Stage/>\n```\n\nNow push the **pressure** up. What happens?'
  it('finds where each spoken sentence ends in the Markdown', () => {
    const a = spokenRevealEnd(md, 'At equilibrium, K c stays constant.', 0)!
    expect(md.slice(0, a.reveal)).toBe('At equilibrium, $K_c$ stays constant [[35:2]].')
    const b = spokenRevealEnd(md, 'Now push the pressure up.', a.next)!
    expect(md.slice(0, b.reveal)).toContain('```ui')            // the lab before it shows with it
    expect(md.slice(0, b.reveal).endsWith('up.')).toBe(true)
    expect(spokenRevealEnd(md, 'Something never said.', b.next)).toBeNull()
  })
})

describe('echo-resistant barge-in, playback envelope & turn_id', () => {
  it('requires >= 500 ms sustained speech and scales threshold with playbackRms', () => {
    let vad = createVadState(0.005)
    // 480 ms of loud speech while teacher speaks must NOT barge in yet
    for (let i = 0; i < 12; i++) {
      const res = stepVad(vad, 0.08, 40, true, { playbackRms: 0.02 })
      vad = res.state
      expect(res.bargeIn).toBe(false)
    }
    // 520 ms triggers barge-in candidate
    const hit = stepVad(vad, 0.08, 40, true, { playbackRms: 0.02 })
    expect(hit.bargeIn).toBe(true)

    // With loud playback (playbackRms = 0.25), moderate echo (0.08) must NOT trigger
    let echoVad = createVadState(0.005)
    for (let i = 0; i < 20; i++) {
      const res = stepVad(echoVad, 0.08, 40, true, { playbackRms: 0.25 })
      echoVad = res.state
      expect(res.bargeIn).toBe(false)
    }
  })

  it('detects teacher echo transcripts while allowing real student interrupts', () => {
    const spoken = ['Watch the lab on screen when reactants are crowded the forward traffic is fast.']
    expect(isEchoTranscript('when reactants are crowded', spoken)).toBe(true)
    expect(isEchoTranscript('the forward traffic is fast', spoken)).toBe(true)
    expect(isEchoTranscript('', spoken)).toBe(true)
    // Real interrupts must pass through
    expect(isEchoTranscript('wait stop', spoken)).toBe(false)
    expect(isEchoTranscript('no why does Q shift right', spoken)).toBe(false)
    expect(isEchoTranscript('hold on explain Kc again', spoken)).toBe(false)
    expect(isEchoTranscript('nahi samajh aaya', spoken)).toBe(false)
  })

  it('computes playback RMS envelope and ignores stale stopped turn_id', () => {
    const samples = new Float32Array(2400) // 100 ms @ 24 kHz
    for (let i = 0; i < 1200; i++) samples[i] = 0.0 // first 50 ms silent
    for (let i = 1200; i < 2400; i++) samples[i] = 0.5 // second 50 ms loud
    const env = computeRmsEnvelope(samples, 24000, 0.05)
    expect(env.length).toBe(2)
    expect(env[0]).toBeCloseTo(0.0, 4)
    expect(env[1]).toBeCloseTo(0.5, 3)

    expect(shouldIgnoreStopped(1, 2)).toBe(true)
    expect(shouldIgnoreStopped(2, 2)).toBe(false)
    expect(shouldIgnoreStopped(undefined, 2)).toBe(false)

    expect(parseServerMessage(JSON.stringify({ type: 'stopped', turn_id: 3 }))).toEqual({
      type: 'stopped',
      turn_id: 3,
    })
    expect(parseServerMessage(JSON.stringify({ type: 'turn_end', turn_id: 4 }))).toEqual({
      type: 'turn_end',
      turn_id: 4,
    })
  })
})

describe('echo vs a real question', () => {
  const said = ['When pressure increases, the reaction shifts right to fewer moles.']
  it('keeps questions that reuse a teacher phrase, drops the teacher heard back', () => {
    expect(isEchoTranscript('Wait, why does the reaction shift right?', said)).toBe(false)
    expect(isEchoTranscript('No, why does pressure increase?', said)).toBe(false)
    expect(isEchoTranscript('when pressure increases the reaction shifts right', said)).toBe(true)
  })
})
