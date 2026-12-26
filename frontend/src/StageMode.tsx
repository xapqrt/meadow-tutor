/**
 * Persistent 80% Interactive Stage (Meadow Tutor — Editorial Drafting Edition).
 * Quiet 3-item topbar (`Stage · Drill · Reference`), Raycast-style `⌘J` Instrument Switcher,
 * direct `⌘1–⌘0` shortcuts, Spacebar Voice Director, and 0ms overnight hydration across all labs.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Mic, Send } from 'lucide-react'
import type { Entry } from './Chat'
import { DirectorBar, stripCues } from './Director'
import { TeacherTurn } from './Turn'
import type { StageCue } from './StageUI'
import { api, type OvernightSession } from './api'
import { useVoiceLive } from './useVoiceLive'
import { LessonSlidesBar, PastSlideHeader } from './LessonSlides'
import {
  LIVE_SLIDE_CURSOR,
  buildSlides,
  goNextSlide,
  goPrevSlide,
  goToSlide,
  isSlideNavShortcut,
  resolveSlideView,
  type SlideCursor,
} from './slides'
import {
  formatLabFinishedMessage,
  parseOpenLab,
  shouldAutoOpenEntry,
  stripStageCues,
  type OpenLab,
} from './stageDriver'

const StageUI = lazy(() => import('./StageUI').then((m) => ({ default: m.StageUI })))
const XRayModal = lazy(() => import('./XRay').then((m) => ({ default: m.XRayModal })))
const CounterfactualLab = lazy(() => import('./Counterfactual').then((m) => ({ default: m.CounterfactualLab })))
const RadarGym = lazy(() => import('./Radar').then((m) => ({ default: m.RadarGym })))
const FormulaDAGPanel = lazy(() => import('./FormulaDAG').then((m) => ({ default: m.FormulaDAGPanel })))
const SanityDrill = lazy(() => import('./AccuracyLabs').then((m) => ({ default: m.SanityDrill })))
const GhostDerivation = lazy(() => import('./AccuracyLabs').then((m) => ({ default: m.GhostDerivation })))
const AutopsyPreflight = lazy(() => import('./AccuracyLabs').then((m) => ({ default: m.AutopsyPreflight })))
const ChemStudio = lazy(() => import('./AccuracyLabs').then((m) => ({ default: m.ChemStudio })))
const TriageSprint = lazy(() => import('./AccuracyLabs').then((m) => ({ default: m.TriageSprint })))
const NeuroLabsModal = lazy(() => import('./NeuroLabs').then((m) => ({ default: m.NeuroLabsModal })))

export type LabTab =
  | 'stage'
  | 'xray'
  | 'radar'
  | 'sanity'
  | 'ghost'
  | 'triage'
  | 'counterfactual'
  | 'dag'
  | 'chem'
  | 'autopsy'
  | 'neuro'
  | 'transcript'

type Group = 'stage' | 'drill' | 'reference'

interface Instrument {
  id: LabTab
  label: string
  hint: string
  group: Group
  key?: string
}

const INSTRUMENTS: Instrument[] = [
  { id: 'stage', label: 'Stage', hint: 'Persistent interactive canvas + Voice Director', group: 'stage', key: '1' },
  { id: 'xray', label: 'X-Ray', hint: '45s cognitive probe & mental-model diff', group: 'drill', key: '2' },
  { id: 'radar', label: 'Radar', hint: '10s trigger spotting & opening-move gym', group: 'drill', key: '3' },
  { id: 'sanity', label: 'Sanity', hint: '5s limit/dimension elimination + SymPy probe', group: 'drill', key: '4' },
  { id: 'ghost', label: 'Ghost', hint: 'Faded multi-step derivations (Fade 1–3)', group: 'drill', key: '5' },
  { id: 'triage', label: 'Triage', hint: '15s +4/−1 skip-sense sprint', group: 'drill', key: '6' },
  { id: 'counterfactual', label: 'Wrong-Eq', hint: 'Compile your candidate equation vs reality', group: 'reference', key: '7' },
  { id: 'dag', label: 'DAG', hint: 'Formula Collapse DAG + Trap-Twin mutations', group: 'reference', key: '8' },
  { id: 'chem', label: 'Chem', hint: 'Organic regioselectivity flips + inorganic exceptions', group: 'reference', key: '9' },
  { id: 'autopsy', label: 'Autopsy', hint: 'Weekly marks-lost tax & 3-rule Pre-Flight Checklist', group: 'reference', key: '0' },
  { id: 'neuro', label: 'Workbench', hint: 'Step Microscope (SymPy/Z3), Calibration, POE, Frame/Phase, 2×2 Matrix, Mol, Wave Tank', group: 'reference' },
  { id: 'transcript', label: 'Log', hint: 'Clean session transcript', group: 'reference' },
]

const DRILL_ITEMS = INSTRUMENTS.filter((i) => i.group === 'drill')
const REF_ITEMS = INSTRUMENTS.filter((i) => i.group === 'reference')

export function StageMode({
  docId,
  chapter,
  entries,
  busy,
  prepared,
  onSend,
  onReloadMessages,
  onExitStage,
}: {
  docId: number
  chapter: string
  entries: Entry[]
  busy: boolean
  prepared?: OvernightSession | null
  onSend: (text: string, opts?: { stageMode?: boolean; stageState?: Record<string, unknown> }) => void
  onReloadMessages?: () => void | Promise<void>
  onExitStage: () => void
}) {
  const [lab, setLab] = useState<LabTab>('stage')
  const [lastDrill, setLastDrill] = useState<LabTab>('xray')
  const [lastRef, setLastRef] = useState<LabTab>('dag')
  const [jumpOpen, setJumpOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [jumpQ, setJumpQ] = useState('')
  const [jumpIdx, setJumpIdx] = useState(0)
  const [cue, setCue] = useState<StageCue | null>(null)
  const [draft, setDraft] = useState('')
  const [composerFocused, setComposerFocused] = useState(false)
  const [autoOpenedLab, setAutoOpenedLab] = useState<OpenLab | null>(null)
  const [pendingAutoOpen, setPendingAutoOpen] = useState<OpenLab | null>(null)
  const [slideCursor, setSlideCursor] = useState<SlideCursor>(LIVE_SLIDE_CURSOR)
  const [slideOverviewOpen, setSlideOverviewOpen] = useState(false)
  const [tsByMsgId, setTsByMsgId] = useState<Record<number, number | null>>({})
  const stageStateRef = useRef<Record<string, unknown>>({})
  const isBrowsingPastRef = useRef(false)
  const jumpInputRef = useRef<HTMLInputElement>(null)
  const lastDocIdRef = useRef<number | null>(null)
  const sawLiveForDocRef = useRef(false)
  const handledCueSigRef = useRef<string | null>(null)

  const applyLab = useCallback((next: LabTab) => {
    setLab(next)
    const meta = INSTRUMENTS.find((i) => i.id === next)
    if (meta?.group === 'drill') setLastDrill(next)
    if (meta?.group === 'reference') setLastRef(next)
    setJumpOpen(false)
    setJumpQ('')
  }, [])

  const openLab = useCallback((next: LabTab) => {
    setAutoOpenedLab(null)
    setPendingAutoOpen(null)
    applyLab(next)
  }, [applyLab])

  const openLabFromTeacher = useCallback((next: OpenLab) => {
    setPendingAutoOpen(null)
    if (next === 'stage') {
      setAutoOpenedLab(null)
      applyLab('stage')
      return
    }
    setAutoOpenedLab(next)
    applyLab(next)
  }, [applyLab])

  const requestTeacherOpen = useCallback((next: OpenLab) => {
    if (isBrowsingPastRef.current) return
    if (composerFocused && draft.trim().length > 0) {
      setPendingAutoOpen(next)
      return
    }
    openLabFromTeacher(next)
  }, [composerFocused, draft, openLabFromTeacher])

  const handleDirectorCue = useCallback((c: StageCue) => {
    if (c.kind === 'open') {
      const target = parseOpenLab(c.arg)
      if (target) requestTeacherOpen(target)
      return
    }
    setCue(c)
  }, [requestTeacherOpen])

  const voice = useVoiceLive({
    docId,
    onCue: handleDirectorCue,
    onTurnEnd: onReloadMessages,
  })

  // Hold Space = push-to-talk while full voice mode is off.
  useEffect(() => {
    if (voice.active || lab !== 'stage' || jumpOpen || helpOpen) return
    const isInteractive = (target: EventTarget | null) => {
      const el = target as HTMLElement | null
      const tag = el?.tagName
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'BUTTON' ||
        tag === 'SELECT' ||
        !!el?.isContentEditable
      )
    }
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (isInteractive(e.target)) return
      e.preventDefault()
      void voice.startPtt()
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      voice.stopPtt()
    }
    const onBlur = () => voice.stopPtt()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [voice.active, voice.startPtt, voice.stopPtt, lab, jumpOpen, helpOpen])

  const activeGroup: Group = useMemo(
    () => INSTRUMENTS.find((i) => i.id === lab)?.group ?? 'stage',
    [lab],
  )

  const filteredInstruments = useMemo(() => {
    const q = jumpQ.trim().toLowerCase()
    if (!q) return INSTRUMENTS
    return INSTRUMENTS.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q) || i.group.includes(q),
    )
  }, [jumpQ])

  useEffect(() => {
    if (jumpOpen) requestAnimationFrame(() => jumpInputRef.current?.focus())
  }, [jumpOpen])

  // Mac-native keyboard navigation: ⌘J instrument switcher, ⌘1..⌘0 direct jump, Esc returns to Stage
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        if (e.key.toLowerCase() === 'j') {
          e.preventDefault()
          setJumpIdx(0); setJumpOpen((v) => !v)
          return
        }
        const hit = INSTRUMENTS.find((n) => n.key === e.key)
        if (hit) {
          e.preventDefault()
          openLab(hit.id)
          return
        }
      }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && (e.target as HTMLElement)?.tagName !== 'INPUT' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
        e.preventDefault(); setHelpOpen((v) => !v); return
      }
      if (e.key === 'Escape') {
        if (helpOpen) { e.preventDefault(); setHelpOpen(false); return }
        if (jumpOpen) {
          e.preventDefault()
          setJumpOpen(false)
        } else if (lab !== 'stage') {
          e.preventDefault()
          setAutoOpenedLab(null)
          setLab('stage')
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lab, jumpOpen, helpOpen])

  const latestTeacher = useMemo(() => {
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i]
      if (e.kind === 'teacher' && e.text.trim()) return e
    }
    return null
  }, [entries])

  const slides = useMemo(() => buildSlides(entries, tsByMsgId), [entries, tsByMsgId])
  const slideView = useMemo(() => resolveSlideView(slides, slideCursor), [slides, slideCursor])
  const { activeIndex: activeSlideIndex, activeSlide, isBrowsingPast, newSlideCount } = slideView
  useEffect(() => {
    isBrowsingPastRef.current = isBrowsingPast
  }, [isBrowsingPast])

  // Fetch message timestamps once per chapter / new persisted teacher turn (read-only).
  const latestMsgId = latestTeacher?.msgId ?? null
  useEffect(() => {
    let dead = false
    api.messages(docId).then((msgs) => {
      if (dead) return
      const next: Record<number, number | null> = {}
      for (const m of msgs) {
        if (m.id != null) next[m.id] = m.ts ?? null
      }
      setTsByMsgId(next)
    }).catch(() => {})
    return () => { dead = true }
  }, [docId, latestMsgId])

  const handlePrevSlide = useCallback(() => {
    setSlideCursor((cur) => goPrevSlide(slides, cur))
  }, [slides])
  const handleNextSlide = useCallback(() => {
    setSlideCursor((cur) => goNextSlide(slides, cur))
  }, [slides])
  const handleJumpSlide = useCallback((idx: number) => {
    setSlideCursor((cur) => goToSlide(slides, idx, cur))
    setSlideOverviewOpen(false)
  }, [slides])
  const handleBackToLive = useCallback(() => {
    setSlideCursor(LIVE_SLIDE_CURSOR)
  }, [])

  // Keyboard navigation: ← / → page through lesson slides when not typing.
  useEffect(() => {
    if (lab !== 'stage' || jumpOpen || helpOpen || slides.length <= 1) return
    const onKey = (e: KeyboardEvent) => {
      const dir = isSlideNavShortcut(e)
      if (!dir) return
      e.preventDefault()
      if (dir === 'prev') handlePrevSlide()
      else handleNextSlide()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lab, jumpOpen, helpOpen, slides.length, handlePrevSlide, handleNextSlide])

  const activeTeacherText = voice.liveTeacherText !== null ? voice.liveTeacherText : (latestTeacher?.text ?? '')
  const activeTeacherLive = voice.liveTeacherText !== null ? voice.liveTeacherActive : !!latestTeacher?.live
  const hasTeacherTurn = voice.liveTeacherText !== null || !!latestTeacher
  const cleanTeacherText = useMemo(
    () => (hasTeacherTurn ? stripStageCues(activeTeacherText) : ''),
    [hasTeacherTurn, activeTeacherText],
  )

  // Reset per-chapter driver and slide navigation state when switching chapters.
  useEffect(() => {
    if (lastDocIdRef.current !== docId) {
      lastDocIdRef.current = docId
      sawLiveForDocRef.current = false
      handledCueSigRef.current = null
      setAutoOpenedLab(null)
      setPendingAutoOpen(null)
      setSlideCursor(LIVE_SLIDE_CURSOR)
      setSlideOverviewOpen(false)
      setTsByMsgId({})
    }
  }, [docId])

  // Watch latest teacher turn and trigger `[open:<lab>]` once after streaming finishes.
  useEffect(() => {
    if (!latestTeacher) return
    if (latestTeacher.live) {
      sawLiveForDocRef.current = true
      return
    }
    const decision = shouldAutoOpenEntry({
      docId,
      entryKey: latestTeacher.key,
      text: latestTeacher.text,
      live: latestTeacher.live,
      msgId: latestTeacher.msgId,
      sawLiveForDoc: sawLiveForDocRef.current,
      lastHandledSig: handledCueSigRef.current,
    })
    if (decision.markHandled) {
      handledCueSigRef.current = decision.signature
      sawLiveForDocRef.current = false
    }
    if (decision.target) {
      requestTeacherOpen(decision.target)
    }
  }, [docId, latestTeacher, requestTeacherOpen])

  // Flush a delayed auto-open once the student blurs the composer or clears their draft.
  useEffect(() => {
    if (!pendingAutoOpen) return
    if (composerFocused && draft.trim().length > 0) return
    const target = pendingAutoOpen
    setPendingAutoOpen(null)
    openLabFromTeacher(target)
  }, [pendingAutoOpen, composerFocused, draft, openLabFromTeacher])

  const activeScript = activeTeacherText || prepared?.lab?.director_script || ''
  const punchline = useMemo(() => {
    const clean = stripCues(activeScript.replace(/```[\s\S]*?```/g, ' ')).trim()
    if (!clean) return prepared?.lab?.hook || `${chapter} — interactive stage.`
    return clean.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 2).join(' ')
  }, [activeScript, prepared, chapter])

  const sendWithState = (text: string) => {
    const clean = text.trim()
    if (!clean) return
    setAutoOpenedLab(null)
    setPendingAutoOpen(null)
    setSlideCursor(LIVE_SLIDE_CURSOR)
    setDraft('')
    setLab('stage')
    if (voice.active && voice.ready && voice.sendText(clean)) {
      return
    }
    onSend(clean, { stageMode: true, stageState: stageStateRef.current })
  }

  const closeLab = (id: LabTab) => {
    if (autoOpenedLab && autoOpenedLab === id) {
      const label = INSTRUMENTS.find((i) => i.id === id)?.label
      setAutoOpenedLab(null)
      sendWithState(formatLabFinishedMessage(autoOpenedLab, label))
      return
    }
    openLab('stage')
  }

  const autoOpenedLabel = autoOpenedLab && lab === autoOpenedLab
    ? INSTRUMENTS.find((i) => i.id === autoOpenedLab)?.label ?? autoOpenedLab
    : null


  // Agent-friendly browser inspection & deterministic control hook
  useEffect(() => {
    const apiObj = {
      version: '4.0-neuro-symbolic',
      state: () => ({
        docId,
        chapter,
        lab,
        activeGroup,
        availableLabs: INSTRUMENTS.map((i) => i.id),
        stageState: stageStateRef.current,
      }),
      openLab: (id: LabTab) => openLab(id),
      sendPrompt: (text: string) => sendWithState(text),
    }
    ;(window as unknown as { __MEADOW__?: typeof apiObj }).__MEADOW__ = apiObj
    return () => {
      delete (window as unknown as { __MEADOW__?: typeof apiObj }).__MEADOW__
    }
  })

  const sameDocPrep = prepared?.doc_id === docId ? prepared : null

  return (
    <div className="stage-shell" data-testid="stage-shell" data-active-lab={lab}>
      <header className="ed-topbar">
        <div className="ed-topbar-title">
          <span className="ed-dot" />
          <strong>{chapter}</strong>
        </div>

        <nav className="ed-nav" aria-label="Primary modes">
          <button type="button" className={activeGroup === 'stage' ? 'is-on' : ''} data-testid="nav-stage" onClick={() => openLab('stage')}>
            Stage
          </button>
          <button type="button" className={activeGroup === 'drill' ? 'is-on' : ''} data-testid="nav-drill" onClick={() => openLab(lastDrill)}>
            Drill
          </button>
          <button type="button" className={activeGroup === 'reference' ? 'is-on' : ''} data-testid="nav-reference" onClick={() => openLab(lastRef)}>
            Reference
          </button>
        </nav>

        <div className="ed-topbar-right">
          <button
            type="button"
            className={`ed-talk-btn${voice.active ? ' is-on' : ''}${voice.active && voice.state === 'loading' ? ' is-loading' : ''}`}
            data-testid="btn-talk"
            aria-pressed={voice.active}
            onClick={() => {
              if (lab !== 'stage') openLab('stage')
              voice.toggleVoice()
            }}
            title={voice.active ? 'End live voice mode' : 'Start live voice mode (or hold Space to talk)'}
          >
            <Mic aria-hidden="true" size={14} />
            <span>{voice.active ? 'Live' : 'Talk'}</span>
          </button>
          <button type="button" className="ed-jump-btn" data-testid="btn-jump" onClick={() => { setJumpIdx(0); setJumpOpen(true) }} title="Jump to any instrument (⌘J)">
            Jump <kbd>⌘J</kbd>
          </button>
          <button type="button" className="ed-jump-btn ed-help-trigger" onClick={() => setHelpOpen((v) => !v)} title="Keyboard shortcuts (?)"><kbd>?</kbd></button>
          <button type="button" className="ed-link" onClick={onExitStage}>Classic chat</button>
        </div>
      </header>

      {activeGroup !== 'stage' && (
        <div className="ed-subbar" role="tablist" aria-label={`${activeGroup} instruments`}>
          {(activeGroup === 'drill' ? DRILL_ITEMS : REF_ITEMS).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              data-testid={`subbar-tab-${item.id}`}
              aria-selected={lab === item.id}
              className={lab === item.id ? 'is-on' : ''}
              onClick={() => openLab(item.id)}
              title={item.hint}
            >
              {item.label}
              {item.key && <kbd>⌘{item.key}</kbd>}
            </button>
          ))}
        </div>
      )}

      {autoOpenedLabel && (
        <div className="ed-auto-banner" role="status" data-testid="auto-open-banner">
          <span className="ed-auto-banner-dot" aria-hidden="true" />
          <span>Your teacher opened {autoOpenedLabel}</span>
          <span className="ed-auto-banner-sep" aria-hidden="true">·</span>
          <button
            type="button"
            className="ed-auto-banner-back"
            data-testid="auto-open-back"
            onClick={() => openLab('stage')}
          >
            Back to lesson
          </button>
        </div>
      )}

      <div className="stage-viewport" data-testid="stage-viewport"><Suspense fallback={<div className="v2-loading">Loading…</div>}>
        {lab === 'stage' && (
          <div className={`ed-stage-canvas${isBrowsingPast ? ' is-past-slide' : ''}`}>
            {!hasTeacherTurn && !isBrowsingPast && <p className="ed-punchline">{punchline}</p>}

            {slides.length > 0 && (
              <LessonSlidesBar
                slides={slides}
                activeIndex={activeSlideIndex}
                isBrowsingPast={isBrowsingPast}
                newSlideCount={newSlideCount}
                liveIncoming={isBrowsingPast && voice.liveTeacherText !== null}
                overviewOpen={slideOverviewOpen}
                onPrev={handlePrevSlide}
                onNext={handleNextSlide}
                onJump={handleJumpSlide}
                onBackToLive={handleBackToLive}
                onToggleOverview={() => setSlideOverviewOpen((v) => !v)}
              />
            )}

            <div className={`ed-surface${isBrowsingPast ? ' is-readonly-slide' : ''}`}>
              {/* Past slide: read-only replay with no answer inputs, no auto-open cues, no voice narration */}
              {isBrowsingPast && activeSlide ? (
                <>
                  <PastSlideHeader slide={activeSlide} total={slides.length} />
                  <TeacherTurn
                    key={activeSlide.id}
                    text={activeSlide.cleanMarkdown}
                    live={false}
                    latest={false}
                    docId={docId}
                    onPick={() => {}}
                  />
                </>
              ) : hasTeacherTurn ? (
                <TeacherTurn
                  text={cleanTeacherText}
                  live={activeTeacherLive}
                  latest
                  docId={docId}
                  onPick={(t) => sendWithState(t)}
                  onAnswer={(t) => sendWithState(t)}
                />
              ) : sameDocPrep?.lab?.jsx ? (
                <StageUI
                  code={sameDocPrep.lab.jsx}
                  cue={cue}
                  onAsk={(p) => sendWithState(p)}
                  onStateChange={(s) => { stageStateRef.current = { ...stageStateRef.current, ...s } }}
                />
              ) : (
                <div className="ed-empty">
                  <h2>{chapter}</h2>
                  <p>Start with a 45-second Cognitive X-Ray to skip what you already know, or drop directly into a playable micro-lab.</p>
                  <div className="ed-empty-actions">
                    <button type="button" className="ed-primary" onClick={() => openLab('xray')}>45s X-Ray <kbd>⌘2</kbd></button>
                    <button type="button" className="ed-ghost" onClick={() => sendWithState(`Start a Break-It-First interactive \`\`\`ui micro-lab for the next idea in ${chapter}.`)}>Break-It-First Lab</button>
                    <button type="button" className="ed-ghost" onClick={() => openLab('sanity')}>5s Sanity Reflex <kbd>⌘4</kbd></button>
                    <button type="button" className="ed-ghost" onClick={() => openLab('triage')}>15s Triage <kbd>⌘6</kbd></button>
                    <button type="button" className="ed-ghost" onClick={() => openLab('neuro')}>Neuro Workbench</button>
                  </div>
                </div>
              )}
            </div>

            {(!isBrowsingPast || voice.showBar) && (
              <DirectorBar
                script={isBrowsingPast ? '' : activeScript}
                active={lab === 'stage' && !jumpOpen && !helpOpen}
                spacebarShortcut={false}
                liveVoice={voice}
                onCue={handleDirectorCue}
                onVoiceAsk={(transcript) => sendWithState(transcript)}
              />
            )}
          </div>
        )}

        {lab === 'xray' && (
          <XRayModal
            docId={docId}
            initialPack={sameDocPrep?.xray ?? null}
            onLaunchPatch={(patchPrompt) => sendWithState(patchPrompt)}
            onClose={() => closeLab('xray')}
          />
        )}
        {lab === 'radar' && <RadarGym docId={docId} onClose={() => closeLab('radar')} />}
        {lab === 'sanity' && <SanityDrill docId={docId} initialDrills={sameDocPrep?.sanity_drills} onClose={() => closeLab('sanity')} />}
        {lab === 'ghost' && <GhostDerivation docId={docId} initialDeriv={sameDocPrep?.ghost_derivation} onClose={() => closeLab('ghost')} />}
        {lab === 'triage' && <TriageSprint docId={docId} onClose={() => closeLab('triage')} />}
        {lab === 'counterfactual' && <CounterfactualLab onClose={() => closeLab('counterfactual')} />}
        {lab === 'dag' && <FormulaDAGPanel docId={docId} onClose={() => closeLab('dag')} />}
        {lab === 'chem' && <ChemStudio initialChem={sameDocPrep?.chem} onClose={() => closeLab('chem')} />}
        {lab === 'autopsy' && <AutopsyPreflight docId={docId} initialData={sameDocPrep?.preflight} onClose={() => closeLab('autopsy')} />}
        {lab === 'neuro' && <NeuroLabsModal onClose={() => closeLab('neuro')} />}

        {lab === 'transcript' && (
          <div className="ed-sheet">
            <div className="ed-head">
              <div>
                <span className="ed-kicker">Reference · transcript</span>
                <h2>Session log</h2>
              </div>
              <button type="button" className="ed-link" onClick={() => openLab('stage')}>Stage <kbd>Esc</kbd></button>
            </div>
            {entries.length === 0 && <p className="ed-muted">No turns recorded in this session yet.</p>}
            {entries.map((e) => (
              <div key={e.key} className="ed-log-row">
                <span className="ed-kicker">{e.kind === 'student' ? 'You' : 'Teacher'}</span>
                <p>{'text' in e ? stripCues(e.text.replace(/```[\s\S]*?```/g, '[interactive stage]')) : ''}</p>
              </div>
            ))}
          </div>
        )}
      </Suspense></div>

      <form className="ed-composer" onSubmit={(e) => { e.preventDefault(); sendWithState(draft) }}>
        <div className="ed-composer-inner">
          <input
            value={draft}
            disabled={busy}
            onFocus={() => setComposerFocused(true)}
            onBlur={() => setComposerFocused(false)}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Stage composer"
            data-testid="stage-composer"
            placeholder={busy ? 'Updating stage…' : voice.active ? 'Type or just speak…' : 'Direct the stage, ask why, or hold Space to talk…'}
          />
          <button type="submit" data-testid="stage-send" disabled={busy || !draft.trim()} className="ed-primary ed-send-btn">
            <Send aria-hidden="true" size={13} /> {busy ? 'Live' : 'Send'}
          </button>
        </div>
      </form>

      {jumpOpen && (
        <div className="ed-jump-backdrop" onClick={() => setJumpOpen(false)}>
          <div className="ed-jump-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Jump to instrument">
            <input
              ref={jumpInputRef}
              className="ed-jump-input"
              value={jumpQ}
              onChange={(e) => { setJumpQ(e.target.value); setJumpIdx(0) }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setJumpIdx((i) => Math.min(filteredInstruments.length - 1, i + 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setJumpIdx((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter' && filteredInstruments[jumpIdx]) {
                  e.preventDefault()
                  openLab(filteredInstruments[jumpIdx].id)
                }
              }}
              placeholder="Jump to instrument (X-Ray, Radar, Sanity, Ghost, Triage, Wrong-Eq, DAG, Chem, Autopsy, Workbench)…"
            />
            <div className="ed-jump-list">
              {filteredInstruments.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ed-jump-row${i === jumpIdx ? ' is-active' : ''}${lab === item.id ? ' is-current' : ''}`}
                  onMouseEnter={() => setJumpIdx(i)}
                  onClick={() => openLab(item.id)}
                >
                  <div>
                    <strong>{item.label}</strong>
                    <span className="ed-jump-hint">{item.hint}</span>
                  </div>
                  <div className="ed-jump-meta">
                    <span className="ed-kicker">{item.group}</span>
                    {item.key && <kbd>⌘{item.key}</kbd>}
                  </div>
                </button>
              ))}
              {filteredInstruments.length === 0 && <p className="ed-muted" style={{ padding: '12px 14px' }}>No matching instrument.</p>}
            </div>
          </div>
        </div>
      )}

      {helpOpen && (
        <div className="ed-jump-backdrop" onClick={() => setHelpOpen(false)}>
          <div className="ed-jump-modal ed-help-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard shortcuts">
            <div className="ed-head" style={{ padding: '14px 16px', margin: 0 }}>
              <div>
                <span className="ed-kicker">Mac ergonomics</span>
                <h3 style={{ fontSize: 18 }}>Keyboard shortcuts</h3>
              </div>
              <button type="button" className="ed-link" onClick={() => setHelpOpen(false)}>Close <kbd>Esc</kbd></button>
            </div>
            <div className="ed-help-grid">
              <div><kbd>⌘J</kbd><span>Jump to any instrument</span></div>
              <div><kbd>⌘K</kbd><span>Search chapters &amp; messages</span></div>
              <div><kbd>⌘1–⌘0</kbd><span>Direct switch (Stage → Autopsy)</span></div>
              <div><kbd>Hold Space</kbd><span>Push-to-talk (when voice mode is off)</span></div>
              <div><kbd>M</kbd><span>Mute / unmute mic in Talk mode</span></div>
              <div><kbd>1–4</kbd><span>Instant answer / Autopsy tag</span></div>
              <div><kbd>↵</kbd><span>Next drill / Compile equation</span></div>
              <div><kbd>← / →</kbd><span>Previous / next lesson slide (or Chem pathway)</span></div>
              <div><kbd>Esc</kbd><span>Return to Stage</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
