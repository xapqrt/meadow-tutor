import React from 'react'
;(globalThis as unknown as { React: typeof React }).React = React
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DirectorBar } from '../src/Director'
import type { VoiceLiveController } from '../src/useVoiceLive'
import {
  computeMeterBars,
  deriveMicPhase,
  deriveYouLine,
  getMicStatusLabel,
  isMuteShortcut,
} from '../src/micState'

function makeVoice(overrides: Partial<VoiceLiveController> = {}): VoiceLiveController {
  return {
    active: true,
    pttActive: false,
    showBar: true,
    connected: true,
    ready: true,
    state: 'listening',
    muted: false,
    error: null,
    models: [],
    voices: [],
    activeModel: null,
    prefs: { voice: null, tts: null, rate: 1 },
    partial: '',
    lastFinal: '',
    lastSignals: null,
    liveTeacherText: null,
    liveTeacherActive: false,
    caption: null,
    audioLevel: 0,
    startVoice: async () => {},
    stopVoice: () => {},
    toggleVoice: () => {},
    startPtt: async () => {},
    stopPtt: () => {},
    toggleMute: () => {},
    interrupt: () => {},
    sendText: () => true,
    updatePrefs: () => {},
    dismissError: () => {},
    ...overrides,
  }
}

describe('deriveMicPhase', () => {
  it('always lets muted win over every other state', () => {
    expect(deriveMicPhase({ state: 'listening', connected: true, muted: true, pttActive: false, partial: 'hi', audioLevel: 0.9 })).toBe('muted')
    expect(deriveMicPhase({ state: 'speaking', connected: true, muted: true, pttActive: false, partial: '', audioLevel: 0 })).toBe('muted')
    expect(deriveMicPhase({ state: 'thinking', connected: true, muted: true, pttActive: false, partial: '', audioLevel: 0 })).toBe('muted')
    expect(deriveMicPhase({ state: 'loading', connected: false, muted: true, pttActive: false, partial: '', audioLevel: 0 })).toBe('muted')
  })

  it('distinguishes connecting vs loading voice model', () => {
    expect(deriveMicPhase({ state: 'loading', connected: false, muted: false, pttActive: false, partial: '', audioLevel: 0 })).toBe('connecting')
    expect(deriveMicPhase({ state: 'loading', connected: true, muted: false, pttActive: false, partial: '', audioLevel: 0 })).toBe('loading')
  })

  it('reports thinking and teacher speaking truthfully', () => {
    expect(deriveMicPhase({ state: 'thinking', connected: true, muted: false, pttActive: false, partial: '', audioLevel: 0.5 })).toBe('thinking')
    expect(deriveMicPhase({ state: 'speaking', connected: true, muted: false, pttActive: false, partial: '', audioLevel: 0.5 })).toBe('teacher_speaking')
  })

  it('reports user_speaking on partial transcript, real audioLevel above threshold, or holdover', () => {
    expect(deriveMicPhase({ state: 'listening', connected: true, muted: false, pttActive: false, partial: 'what is', audioLevel: 0 })).toBe('user_speaking')
    expect(deriveMicPhase({ state: 'listening', connected: true, muted: false, pttActive: false, partial: '', audioLevel: 0.25 })).toBe('user_speaking')
    expect(deriveMicPhase({ state: 'listening', connected: true, muted: false, pttActive: false, partial: '', audioLevel: 0.01, speakingHold: true })).toBe('user_speaking')
  })

  it('stays listening when silent (including silent Spacebar hold)', () => {
    expect(deriveMicPhase({ state: 'listening', connected: true, muted: false, pttActive: false, partial: '', audioLevel: 0.02 })).toBe('listening')
    expect(deriveMicPhase({ state: 'listening', connected: true, muted: false, pttActive: true, partial: '', audioLevel: 0 })).toBe('listening')
    expect(getMicStatusLabel('listening', true)).toBe('Listening · release Space')
    expect(getMicStatusLabel('muted', false)).toBe('Mic off')
  })
})

describe('computeMeterBars', () => {
  it('stays flat when muted or silent', () => {
    expect(computeMeterBars(0, false)).toEqual([0.18, 0.18, 0.18, 0.18, 0.18])
    expect(computeMeterBars(0.95, true)).toEqual([0.18, 0.18, 0.18, 0.18, 0.18])
  })

  it('scales monotonically with real audio level and stays within [0.18, 1]', () => {
    const low = computeMeterBars(0.15, false)
    const high = computeMeterBars(0.85, false)
    expect(high[2]).toBeGreaterThan(low[2])
    expect(high[2]).toBeGreaterThan(high[0])
    for (const h of [...low, ...high]) {
      expect(h).toBeGreaterThanOrEqual(0.18)
      expect(h).toBeLessThanOrEqual(1)
    }
  })
})

describe('deriveYouLine', () => {
  it('prefers partial transcript while speaking over final and missed hints', () => {
    expect(deriveYouLine({
      phase: 'user_speaking',
      pttActive: false,
      partial: 'why does equilibrium',
      visibleFinal: 'old text',
      missedSpeech: true,
    })).toEqual({ kind: 'partial', text: 'why does equilibrium' })
  })

  it('shows final text until cleared, then missed hint when nothing was heard', () => {
    expect(deriveYouLine({
      phase: 'thinking',
      pttActive: false,
      partial: '',
      visibleFinal: 'why does pressure shift it?',
      missedSpeech: false,
    })).toEqual({ kind: 'final', text: 'why does pressure shift it?' })

    expect(deriveYouLine({
      phase: 'listening',
      pttActive: false,
      partial: '',
      visibleFinal: '',
      missedSpeech: true,
    })).toEqual({ kind: 'missed', text: "Didn't catch that, try again" })
  })

  it('hides missed hint when muted or while the teacher is thinking/speaking', () => {
    expect(deriveYouLine({ phase: 'muted', pttActive: false, partial: '', visibleFinal: '', missedSpeech: true }).kind).toBe('hint')
    expect(deriveYouLine({ phase: 'teacher_speaking', pttActive: false, partial: '', visibleFinal: '', missedSpeech: true }).kind).toBe('hint')
  })
})

describe('isMuteShortcut', () => {
  const div = { tagName: 'DIV', isContentEditable: false, closest: () => null } as unknown as EventTarget
  const input = { tagName: 'INPUT', isContentEditable: false, closest: () => null } as unknown as EventTarget
  const editable = { tagName: 'DIV', isContentEditable: true, closest: () => null } as unknown as EventTarget

  it('matches plain M outside editable inputs', () => {
    expect(isMuteShortcut({ key: 'm', target: div })).toBe(true)
    expect(isMuteShortcut({ key: 'M', target: div })).toBe(true)
    expect(isMuteShortcut({ key: 'm', repeat: true, target: div })).toBe(false)
    expect(isMuteShortcut({ key: 'm', metaKey: true, target: div })).toBe(false)
    expect(isMuteShortcut({ key: 'm', ctrlKey: true, target: div })).toBe(false)
    expect(isMuteShortcut({ key: 'm', target: input })).toBe(false)
    expect(isMuteShortcut({ key: 'm', target: editable })).toBe(false)
    expect(isMuteShortcut({ key: 'k', target: div })).toBe(false)
  })
})

describe('DirectorBar live voice rendering', () => {
  it('renders unmistakable Mic off state when muted', () => {
    const html = renderToStaticMarkup(<DirectorBar script="" liveVoice={makeVoice({ muted: true })} />)
    expect(html).toContain('data-mic-phase="muted"')
    expect(html).toContain('Mic off')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('unmute')
  })

  it('renders live level meter bars and italic partial transcript when user is speaking', () => {
    const html = renderToStaticMarkup(
      <DirectorBar
        script=""
        liveVoice={makeVoice({ state: 'listening', audioLevel: 0.62, partial: 'if volume decreases' })}
      />,
    )
    expect(html).toContain('data-mic-phase="user_speaking"')
    expect(html).toContain('data-testid="voice-level-meter"')
    expect(html).toContain('You&#x27;re speaking')
    expect(html).toContain('<em data-testid="voice-transcript">if volume decreases</em>')
  })

  it('renders Heard final transcript while thinking and spinner icon', () => {
    const html = renderToStaticMarkup(
      <DirectorBar
        script=""
        liveVoice={makeVoice({ state: 'thinking', lastFinal: 'explain Le Chatelier' })}
      />,
    )
    expect(html).toContain('data-mic-phase="thinking"')
    expect(html).toContain('vl-spinner')
    expect(html).toContain('Heard:')
    expect(html).toContain('explain Le Chatelier')
  })

  it('renders open-mic indicator subtly while teacher is speaking', () => {
    const html = renderToStaticMarkup(
      <DirectorBar
        script=""
        liveVoice={makeVoice({
          state: 'speaking',
          caption: { id: 1, text: 'Pressure rises.', words: [{ w: 'Pressure', start: 0, end: 0.4 }, { w: 'rises.', start: 0.4, end: 0.9 }], wordIndex: 0 },
        })}
      />,
    )
    expect(html).toContain('data-mic-phase="teacher_speaking"')
    expect(html).toContain('data-testid="voice-open-hint"')
    expect(html).toContain('Interrupt')
    expect(html).toContain('dir-word is-now')
  })
})
