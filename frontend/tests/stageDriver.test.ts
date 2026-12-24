import { describe, expect, it } from 'vitest'
import {
  extractOpenCue,
  formatLabFinishedMessage,
  parseOpenLab,
  shouldAutoOpenEntry,
  stripStageCues,
} from '../src/stageDriver'

describe('stageDriver helpers', () => {
  it('extracts valid [open:<lab>] cues and ignores unknown labs', () => {
    expect(extractOpenCue('Quick check now.\n[open:radar]')).toBe('radar')
    expect(extractOpenCue('[OPEN: xray ]')).toBe('xray')
    expect(extractOpenCue('Try [open:bogus] instead.')).toBeNull()
    expect(extractOpenCue('No cue here.')).toBeNull()
    expect(extractOpenCue('First [open:unknown] then [open:sanity].')).toBe('sanity')
  })

  it('ignores [open:<lab>] examples inside fenced code blocks', () => {
    const text = 'Here is prose.\n```md\n[open:xray]\n```\nDone.'
    expect(extractOpenCue(text)).toBeNull()
    expect(extractOpenCue(`${text}\n[open:dag]`)).toBe('dag')
  })

  it('validates lab ids with parseOpenLab', () => {
    expect(parseOpenLab('chem')).toBe('chem')
    expect(parseOpenLab(' Stage ')).toBe('stage')
    expect(parseOpenLab('counterfactual')).toBe('counterfactual')
    expect(parseOpenLab('autopsy')).toBeNull()
    expect(parseOpenLab('')).toBeNull()
    expect(parseOpenLab(null)).toBeNull()
  })

  it('strips inline cues while preserving markdown newlines and code blocks', () => {
    const raw = [
      '[focus:eq1] Watch the denominator.',
      '',
      'Second line [animate:r 1->3] drops by 9. [pause:interact]',
      '[open:radar]',
      '```ui',
      'return <Stage title="Keep [focus:inside] and [open:xray]" />;',
      '```',
    ].join('\n')
    expect(stripStageCues(raw)).toBe([
      'Watch the denominator.',
      '',
      'Second line drops by 9.',
      '```ui',
      'return <Stage title="Keep [focus:inside] and [open:xray]" />;',
      '```',
    ].join('\n'))
  })

  it('leaves streaming unclosed code fences untouched', () => {
    const raw = 'Intro.\n[open:ghost]\n```ui\nconst x = "[focus:keep]";'
    expect(stripStageCues(raw)).toBe('Intro.\n```ui\nconst x = "[focus:keep]";')
  })

  it('triggers auto-open once per completed live turn and skips loaded history', () => {
    const hist = shouldAutoOpenEntry({
      docId: 1,
      entryKey: 'm1',
      text: 'Old reply.\n[open:xray]',
      live: false,
      msgId: 42,
      sawLiveForDoc: false,
      lastHandledSig: null,
    })
    expect(hist.target).toBeNull()
    expect(hist.markHandled).toBe(true)

    const streaming = shouldAutoOpenEntry({
      docId: 1,
      entryKey: 't2',
      text: 'Check this.\n[open:radar]',
      live: true,
      sawLiveForDoc: true,
      lastHandledSig: hist.signature,
    })
    expect(streaming.target).toBeNull()
    expect(streaming.markHandled).toBe(false)

    const done = shouldAutoOpenEntry({
      docId: 1,
      entryKey: 't2',
      text: 'Check this.\n[open:radar]',
      live: false,
      sawLiveForDoc: true,
      lastHandledSig: hist.signature,
    })
    expect(done.target).toBe('radar')
    expect(done.markHandled).toBe(true)

    const rerun = shouldAutoOpenEntry({
      docId: 1,
      entryKey: 't2',
      text: 'Check this.\n[open:radar]',
      live: false,
      sawLiveForDoc: false,
      lastHandledSig: done.signature,
    })
    expect(rerun.target).toBeNull()
    expect(rerun.markHandled).toBe(false)

    const resumed = shouldAutoOpenEntry({
      docId: 1,
      entryKey: 'm3',
      text: 'Finished while away.\n[open:triage]',
      live: false,
      msgId: 99,
      sawLiveForDoc: true,
      lastHandledSig: done.signature,
    })
    expect(resumed.target).toBe('triage')
    expect(resumed.markHandled).toBe(true)
  })

  it('formats auto-return completion messages cleanly', () => {
    expect(formatLabFinishedMessage('radar')).toBe('Finished the 10-second Radar.')
    expect(formatLabFinishedMessage('xray')).toBe('Finished the 45-second X-Ray.')
    expect(formatLabFinishedMessage('sanity')).toBe('Finished the 5-second Sanity drill.')
    expect(formatLabFinishedMessage('stage', 'Stage')).toBe('Finished Stage.')
  })
})
