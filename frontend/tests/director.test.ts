import { describe, expect, it } from 'vitest'
import {
  buildDirectorSentences,
  hasNaturalVoice,
  parseDirectorScript,
  rankEnglishVoices,
  splitSentences,
  stripCues,
  tokenizeWords,
} from '../src/Director'

describe('Voice Director Script parser', () => {
  it('extracts synchronized cues and strips code blocks', () => {
    const raw = `
      [focus:eq1] Watch the denominator.
      \`\`\`ui
      <Stage title="ignored" />
      \`\`\`
      [animate:r 1->3] Triple the distance and E drops by 9. [pause:interact]
    `
    const segs = parseDirectorScript(raw)
    expect(segs.length).toBeGreaterThanOrEqual(2)
    expect(segs[0].cues[0]).toEqual({ kind: 'focus', arg: 'eq1' })
    expect(segs[0].text).toContain('Watch the denominator')
    expect(segs[1].cues[0]).toEqual({ kind: 'animate', arg: 'r 1->3' })
  })

  it('strips inline cues cleanly for captions, including open cues', () => {
    expect(stripCues('[focus:a] Hello [open:xray] [animate:x 0->5] world [open:stage].')).toBe('Hello world .')
    expect(stripCues('[open:radar] Check your timing.')).toBe('Check your timing.')
  })

  it('parses open cues into segments without speaking them', () => {
    const segs = parseDirectorScript('[open:xray] Look at the force diagram. [open:radar] Now try a drill.')
    expect(segs).toEqual([
      { text: 'Look at the force diagram.', cues: [{ kind: 'open', arg: 'xray' }] },
      { text: 'Now try a drill.', cues: [{ kind: 'open', arg: 'radar' }] },
    ])
  })
})

describe('Sentence splitting and cue attachment', () => {
  it('does not split on decimals or common abbreviations', () => {
    const text = 'Use e.g. 0.24 m/s as the initial speed. Check Dr. Rao in Eq. 2 vs. Fig. 1! Ready?'
    expect(splitSentences(text)).toEqual([
      'Use e.g. 0.24 m/s as the initial speed.',
      'Check Dr. Rao in Eq. 2 vs. Fig. 1!',
      'Ready?',
    ])
  })

  it('handles i.e., etc., initials, and decimals inside one sentence', () => {
    const text = 'The slope is 3.14, i.e. roughly pi, etc. Next, J. Clerk Maxwell unified the fields.'
    expect(splitSentences(text)).toEqual([
      'The slope is 3.14, i.e. roughly pi, etc.',
      'Next, J. Clerk Maxwell unified the fields.',
    ])
    expect(splitSentences('Check mass, force, etc. and energy first.')).toEqual([
      'Check mass, force, etc. and energy first.',
    ])
  })

  it('attaches segment cues only to the first sentence of each segment', () => {
    const segs = parseDirectorScript('[focus:eq1] First idea. Second idea! [open:stage] Third idea. [pause:interact]')
    expect(buildDirectorSentences(segs)).toEqual([
      { text: 'First idea.', cues: [{ kind: 'focus', arg: 'eq1' }] },
      { text: 'Second idea!', cues: [] },
      { text: 'Third idea.', cues: [{ kind: 'open', arg: 'stage' }] },
      { text: '', cues: [{ kind: 'pause', arg: 'interact' }] },
    ])
  })

  it('tokenizes words with exact character spans', () => {
    const s = 'Force is 0.24 N.'
    const words = tokenizeWords(s)
    expect(words).toEqual([
      { text: 'Force', start: 0, end: 5 },
      { text: 'is', start: 6, end: 8 },
      { text: '0.24', start: 9, end: 13 },
      { text: 'N.', start: 14, end: 16 },
    ])
    for (const w of words) {
      expect(s.slice(w.start, w.end)).toBe(w.text)
    }
  })
})

describe('English voice ranking', () => {
  it('filters to English voices and sorts Premium, Enhanced, Siri, then others', () => {
    const voices = [
      { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
      { name: 'Thomas', lang: 'fr-FR', voiceURI: 'thomas' },
      { name: 'Zoe (Enhanced)', lang: 'en-US', voiceURI: 'zoe-enh' },
      { name: 'Siri Voice 1', lang: 'en-GB', voiceURI: 'siri-1' },
      { name: 'Ava (Premium)', lang: 'en-US', voiceURI: 'ava-prem' },
      { name: 'Daniel', lang: 'en-GB', voiceURI: 'daniel' },
    ]
    const ranked = rankEnglishVoices(voices)
    expect(ranked.map((v) => v.name)).toEqual([
      'Ava (Premium)',
      'Zoe (Enhanced)',
      'Siri Voice 1',
      'Daniel',
      'Samantha',
    ])
    expect(hasNaturalVoice(voices)).toBe(true)
  })

  it('detects when no Premium or Enhanced English voice is installed', () => {
    const voices = [
      { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
      { name: 'Amelie (Premium)', lang: 'fr-FR', voiceURI: 'amelie' },
      { name: 'Siri Voice 2', lang: 'en-US', voiceURI: 'siri-2' },
    ]
    expect(hasNaturalVoice(voices)).toBe(false)
  })
  it('never defaults to a novelty voice when no premium voice is installed', () => {
    const voices = ['Albert', 'Bubbles', 'Samantha', 'Zarvox', 'Daniel'].map((name) => ({ name, lang: 'en-US', voiceURI: name }))
    expect(rankEnglishVoices(voices)[0].name).toBe('Daniel')
    expect(rankEnglishVoices(voices).slice(-3).map((v) => v.name)).toEqual(['Albert', 'Bubbles', 'Zarvox'])
  })
})
