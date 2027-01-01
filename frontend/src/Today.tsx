import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CardSkeleton } from './CardSkeleton'
import { CardSlot } from './CardSlot'
import { motion } from 'motion/react'
import { ArrowRight, Clock, Flame, Gauge, Mail, Plus, Repeat, Route, Target, Timer, TriangleAlert, Moon, Sun, Trophy, X } from 'lucide-react'
import { api, type Insights, type OvernightSession, type SessionPlan } from './api'
import { Garden } from './Garden'
import { T } from './copy'
import { applyTheme, toggleTheme, type Theme } from './theme'
import { GoalPanel } from './Widgets'
import { Md } from './Md'
import { normalizeLastMock, lastMockText, subjectAccuracyChip } from './lastmock'
import { normalizeMockStreak, mockStreakText } from './mockstreak'
import { normalizeMockTrend, mockTrendText } from './trendarrow'
import { headerPlanLine } from './headerplan'
const SarvamPhotoQuiz = lazy(() => import("./SarvamPhotoQuiz").then(m => ({ default: m.SarvamPhotoQuiz })))
const SarvamLadder = lazy(() => import("./SarvamLadder").then(m => ({ default: m.SarvamLadder })))
const SarvamBrainDump = lazy(() => import("./SarvamBrainDump").then(m => ({ default: m.SarvamBrainDump })))
const SarvamFormulaDrill = lazy(() => import("./SarvamFormulaDrill").then(m => ({ default: m.SarvamFormulaDrill })))
const SarvamMythCheck = lazy(() => import("./SarvamMythCheck").then(m => ({ default: m.SarvamMythCheck })))
const SarvamSpeedRound = lazy(() => import("./SarvamSpeedRound").then(m => ({ default: m.SarvamSpeedRound })))
const SarvamFlashcards = lazy(() => import("./SarvamFlashcards").then(m => ({ default: m.SarvamFlashcards })))
const SarvamReview = lazy(() => import("./SarvamReview").then(m => ({ default: m.SarvamReview })))
const SarvamDeckStats = lazy(() => import("./SarvamDeckStats").then(m => ({ default: m.SarvamDeckStats })))
const SarvamStreak = lazy(() => import("./SarvamStreak").then(m => ({ default: m.SarvamStreak })))
const SarvamConfusionPairs = lazy(() => import("./SarvamConfusionPairs").then(m => ({ default: m.SarvamConfusionPairs })))
const SarvamDueForecast = lazy(() => import("./SarvamDueForecast").then(m => ({ default: m.SarvamDueForecast })))
const SarvamTopicAccuracy = lazy(() => import("./SarvamTopicAccuracy").then(m => ({ default: m.SarvamTopicAccuracy })))
const SarvamTrouble = lazy(() => import("./SarvamTrouble").then(m => ({ default: m.SarvamTrouble })))
const SarvamRetention = lazy(() => import("./SarvamRetention").then(m => ({ default: m.SarvamRetention })))
const SarvamDrill = lazy(() => import("./SarvamDrill").then(m => ({ default: m.SarvamDrill })))
const SarvamVoiceAnswer = lazy(() => import("./SarvamVoiceAnswer").then(m => ({ default: m.SarvamVoiceAnswer })))
const SarvamBossBattle = lazy(() => import("./SarvamBossBattle").then(m => ({ default: m.SarvamBossBattle })))
const SarvamMastery = lazy(() => import("./SarvamMastery").then(m => ({ default: m.SarvamMastery })))
const SarvamLoadBalance = lazy(() => import("./SarvamLoadBalance").then(m => ({ default: m.SarvamLoadBalance })))
const SarvamQuizMix = lazy(() => import("./SarvamQuizMix").then(m => ({ default: m.SarvamQuizMix })))
const SarvamMistakeReplay = lazy(() => import("./SarvamMistakeReplay").then(m => ({ default: m.SarvamMistakeReplay })))
const SarvamMockTest = lazy(() => import("./SarvamMockTest").then(m => ({ default: m.SarvamMockTest })))
const SarvamRunRate = lazy(() => import("./SarvamRunRate").then(m => ({ default: m.SarvamRunRate })))
const SarvamPlan = lazy(() => import("./SarvamPlan").then(m => ({ default: m.SarvamPlan })))
const SarvamStartHere = lazy(() => import("./SarvamStartHere").then(m => ({ default: m.SarvamStartHere })))
const SarvamReadiness = lazy(() => import("./SarvamReadiness").then(m => ({ default: m.SarvamReadiness })))
const SarvamDeckExport = lazy(() => import("./SarvamDeckExport").then(m => ({ default: m.SarvamDeckExport })))
const SarvamGradeMix = lazy(() => import("./SarvamGradeMix").then(m => ({ default: m.SarvamGradeMix })))
const SarvamDeckImport = lazy(() => import("./SarvamDeckImport").then(m => ({ default: m.SarvamDeckImport })))
const SarvamDeckBrowser = lazy(() => import("./SarvamDeckBrowser").then(m => ({ default: m.SarvamDeckBrowser })))
const SarvamCardHistory = lazy(() => import("./SarvamCardHistory").then(m => ({ default: m.SarvamCardHistory })))
const SarvamTopicMastery = lazy(() => import("./SarvamTopicMastery").then(m => ({ default: m.SarvamTopicMastery })))
const SarvamReviewClock = lazy(() => import("./SarvamReviewClock").then(m => ({ default: m.SarvamReviewClock })))
const SarvamWhatIf = lazy(() => import("./SarvamWhatIf").then(m => ({ default: m.SarvamWhatIf })))
const SarvamNextUp = lazy(() => import("./SarvamNextUp").then(m => ({ default: m.SarvamNextUp })))
const SarvamWeeklyDigest = lazy(() => import("./SarvamWeeklyDigest").then(m => ({ default: m.SarvamWeeklyDigest })))
const SarvamMistakeTypes = lazy(() => import("./SarvamMistakeTypes").then(m => ({ default: m.SarvamMistakeTypes })))
const SarvamCheatSheet = lazy(() => import("./SarvamCheatSheet").then(m => ({ default: m.SarvamCheatSheet })))
const SarvamPanic = lazy(() => import("./SarvamPanic").then(m => ({ default: m.SarvamPanic })))
const SarvamExamDay = lazy(() => import("./SarvamExamDay").then(m => ({ default: m.SarvamExamDay })))
const SarvamTeachBack = lazy(() => import("./SarvamTeachBack").then(m => ({ default: m.SarvamTeachBack })))
const SarvamHeatmap = lazy(() => import("./SarvamHeatmap").then(m => ({ default: m.SarvamHeatmap })))
const SarvamExam = lazy(() => import("./SarvamExam").then(m => ({ default: m.SarvamExam })))
const SarvamFocusTimer = lazy(() => import("./SarvamFocusTimer").then(m => ({ default: m.SarvamFocusTimer })))
const SarvamSessionComposer = lazy(() => import("./SarvamSessionComposer").then(m => ({ default: m.SarvamSessionComposer })))
const SarvamAudio = lazy(() => import("./SarvamAudio").then(m => ({ default: m.SarvamAudio })))
const SarvamAudioFlashcards = lazy(() => import("./SarvamAudioFlashcards").then(m => ({ default: m.SarvamAudioFlashcards })))
const SarvamEli5 = lazy(() => import("./SarvamEli5").then(m => ({ default: m.SarvamEli5 })))
const SarvamProductMap = lazy(() => import("./SarvamProductMap").then(m => ({ default: m.SarvamProductMap })))
const SarvamVideoLesson = lazy(() => import("./SarvamVideoLesson").then(m => ({ default: m.SarvamVideoLesson })))
const SarvamDoubt = lazy(() => import("./SarvamDoubt").then(m => ({ default: m.SarvamDoubt })))
const SarvamMistakes = lazy(() => import("./SarvamMistakes").then(m => ({ default: m.SarvamMistakes })))
const SarvamQuestionBank = lazy(() => import("./SarvamQuestionBank").then(m => ({ default: m.SarvamQuestionBank })))
const SarvamGrade = lazy(() => import("./SarvamGrade").then(m => ({ default: m.SarvamGrade })))
const SarvamTopic3D = lazy(() => import("./SarvamTopic3D").then(m => ({ default: m.SarvamTopic3D })))
const SarvamSessionLog = lazy(() => import("./SarvamSessionLog").then(m => ({ default: m.SarvamSessionLog })))
const SarvamPaceForecast = lazy(() => import("./SarvamPaceForecast").then(m => ({ default: m.SarvamPaceForecast })))
const TopicTree3D = lazy(() => import("./TopicTree3D").then(m => ({ default: m.TopicTree3D })))
const SarvamDemoTour = lazy(() => import("./SarvamDemoTour").then(m => ({ default: m.SarvamDemoTour })))
const SarvamLevelUp = lazy(() => import("./SarvamLevelUp").then(m => ({ default: m.SarvamLevelUp })))

const sarvamCards = [SarvamDemoTour, SarvamPhotoQuiz, SarvamLadder, SarvamStreak, SarvamConfusionPairs, SarvamBossBattle, SarvamMistakeReplay, SarvamFlashcards, SarvamBrainDump, SarvamFormulaDrill, SarvamMythCheck, SarvamSpeedRound, SarvamFocusTimer, SarvamSessionComposer, SarvamReview, SarvamStartHere, SarvamDeckStats, SarvamReadiness, SarvamDeckExport, SarvamGradeMix, SarvamDeckImport, SarvamDeckBrowser, SarvamCardHistory, SarvamTopicMastery, SarvamReviewClock, SarvamWhatIf, SarvamLevelUp, SarvamDueForecast, SarvamTopicAccuracy, SarvamTrouble, SarvamRetention, SarvamDrill, SarvamMockTest, SarvamVoiceAnswer, SarvamMastery, SarvamQuizMix, SarvamMistakeTypes, SarvamRunRate, SarvamPlan, SarvamLoadBalance, SarvamWeeklyDigest, SarvamSessionLog, SarvamPaceForecast, SarvamNextUp, SarvamCheatSheet, SarvamPanic, SarvamExamDay, SarvamTeachBack, SarvamHeatmap, SarvamExam, SarvamAudio, SarvamAudioFlashcards, SarvamEli5, SarvamProductMap, SarvamDoubt, SarvamMistakes, SarvamQuestionBank, SarvamGrade, SarvamTopic3D, SarvamVideoLesson, TopicTree3D]
const MOCK_CARD_INDEX = sarvamCards.indexOf(SarvamMockTest)
const FLASHCARDS_CARD_INDEX = sarvamCards.indexOf(SarvamFlashcards)

import { todayShortcuts, shortcutTitle } from './todayShortcuts'
import { chipDueFlag, deckReviewCta, flowDues, upNextTitle } from './todaydues'
import { ShortcutSheet } from './ShortcutSheet'
import { JUMP_LABELS, jumpId, jumpTo, activeCardIndex } from './jumpnav'
import type { Goal } from './types'

export type TodayData = {
  chapters: { id: number; subject: string | null; chapter: string; pages: number; map_total: number; map_mastered: number; next: string | null; due: number; bank: number; mistakes: number; map_error?: string | null }[]
  week: { day: string; label: string; right: number; messages: number }[]
  weak: { doc_id: number; name: string; evidence: string; count: number; chapter: string }[]
  tags: { tag: string; n: number }[]
  shaky: { doc_id: number; concept: string; p: number; chapter: string }[]
  due_total: number
  streak: number
  today: number
}

/** The start screen: what to do today, how the week went, and where you are weak. */
export function Today({ data, goal, onGoal, onOpen, onAsk, onExam, onUploaded, onReview }: {
  data: TodayData | null; goal: Goal | null; onGoal: (g: Goal) => void
  onOpen: (id: number) => void; onAsk: (docId: number, text: string) => void
  onExam: (docIds: number[]) => void; onUploaded: () => void; onReview: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [ins, setIns] = useState<Insights | null>(null)
  const [letterOpen, setLetterOpen] = useState(true)
  const [overnight, setOvernight] = useState<OvernightSession | null>(null)
  const [prepping, setPrepping] = useState(false)
  const [navHidden, setNavHidden] = useState(false)
  const lastY = useRef(0)
  const suppressHide = useRef(0)
  const [activeChip, setActiveChip] = useState(0)
  const [firstVisit, setFirstVisit] = useState(() => {
    try { return !localStorage.getItem('mt-first-visit') } catch { return false }
  })
  // The demo tour autostarts on a first visit; when it does, the start banner steps aside.
  const [tourAuto, setTourAuto] = useState(false)
  useEffect(() => {
    const onAuto = () => setTourAuto(true)
    window.addEventListener("mt:tour-autostart", onAuto)
    return () => window.removeEventListener("mt:tour-autostart", onAuto)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tgt = e.target as HTMLElement | null
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable)) return
      const k = e.key.toLowerCase()
      if (k === 'r' && flowDues(data).flow > 0) { e.preventDefault(); onReview() }
      else if (k === 'n') { e.preventDefault(); input.current?.click() }
      else if (/^[1-9]$/.test(k) && data) { e.preventDefault(); const i = parseInt(k, 10) - 1; suppressHide.current = Date.now() + 1200; jumpTo(i); setActiveChip(i) }
      else if (k === 'e' && data) {
        const ex = data.chapters.filter((c) => c.bank > 0)
        if (ex.length) { e.preventDefault(); onExam(ex.map((c) => c.id)) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [data, onReview, onExam])
  useEffect(() => { api.insights().then(setIns).catch(() => {}); api.overnightSession().then((r) => setOvernight(r.session)).catch(() => {}) }, [data])

  useEffect(() => {
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const els = Array.from(document.querySelectorAll<HTMLElement>('.jump-anchor'))
        setActiveChip(activeCardIndex(els.map((el) => el.getBoundingClientRect().top), window.innerHeight * 0.35))
        const sc = document.querySelector('.scroll') as HTMLElement | null
        const y = sc ? sc.scrollTop : window.scrollY
        if (Date.now() < suppressHide.current) setNavHidden(false)
        else if (y <= 120) setNavHidden(false)
        else if (y - lastY.current > 6) setNavHidden(true)
        else if (lastY.current - y > 6) setNavHidden(false)
        lastY.current = y
      })
    }
    onScroll()
    const scroller = document.querySelector('.scroll') as HTMLElement | null
    scroller?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { scroller?.removeEventListener('scroll', onScroll); window.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [])
  useEffect(() => {
    const hash = window.location.hash
    if (!/^#[A-Za-z][\w-]*$/.test(hash)) return
    let tries = 0
    const iv = setInterval(() => {
      const el = document.querySelector<HTMLElement>(hash)
      if (el) { clearInterval(iv); suppressHide.current = Date.now() + 1200; el.scrollIntoView({ block: 'start' }) }
      else if (++tries > 12) clearInterval(iv)
    }, 150)
    return () => clearInterval(iv)
  }, [])
  useEffect(() => {
    const chip = document.querySelectorAll('.jumpchip')[activeChip] as HTMLElement | undefined
    const row = chip?.parentElement as HTMLElement | null
    if (!chip || !row) return
    const center = () => {
      const cr = chip.getBoundingClientRect()
      const rr = row.getBoundingClientRect()
      row.scrollBy({ left: cr.left + cr.width / 2 - (rr.left + rr.width / 2), behavior: 'smooth' })
    }
    // A chip click starts a smooth desk scroll in the same tick; a smooth strip
    // scroll right then cancels it in Chrome and the card never lands. Defer the
    // strip centering until the desk scroll has finished (1910 fire).
    if (Date.now() < suppressHide.current) {
      const t = window.setTimeout(center, 1300)
      return () => window.clearTimeout(t)
    }
    center()
  }, [activeChip])
  const [theme, setTheme] = useState<Theme>(() => ((document.documentElement.dataset.theme as Theme) ?? "light"))
  const [lastMock, setLastMock] = useState<string | null>(null)
  const [mockHist, setMockHist] = useState<unknown>(null)
  const [mockStreak, setMockStreak] = useState<string | null>(null)
  const [mockTrend, setMockTrend] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    fetch("/api/sarvam/mock-test/history").then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive) { setLastMock(lastMockText(normalizeLastMock(d))); setMockStreak(mockStreakText(normalizeMockStreak(d))); setMockTrend(mockTrendText(normalizeMockTrend(d))); setMockHist(d) } })
      .catch(() => null)
    return () => { alive = false }
  }, [])
  const [cramExam, setCramExam] = useState<string | null>(null)
  const [cramDays, setCramDays] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    import("./SarvamExamDay").then((m) =>
      fetch("/api/sarvam/countdown")
        .then(async (r) => { if (!r.ok) throw new Error(r.statusText); return m.normalizeCram(await r.json()) })
        .then((c) => { if (alive && c) { setCramExam(c.exam); setCramDays(c.days_left) } })
        .catch(() => null)
    ).catch(() => null)
    return () => { alive = false }
  }, [])
  const [headerPlan, setHeaderPlan] = useState<SessionPlan | null>(null)
  useEffect(() => { api.plan(40).then((p) => setHeaderPlan(p)).catch(() => {}) }, [])
  if (!data) return <div className="today"><p className="muted">{T.loadingDesk}</p></div>
  const hello = T.hello()
  const max = Math.max(1, ...data.week.map((w) => w.right))
  const examable = data.chapters.filter((c) => c.bank > 0)
  const upload = async (files: FileList | null) => {
    if (!files) return
    setBusy(true)
    for (const f of Array.from(files).filter((f) => f.name.toLowerCase().endsWith('.pdf'))) await api.upload(f).catch(() => null)
    setBusy(false); onUploaded()
  }
  const { flow: flowDue, deck: deckDue } = flowDues(data)
  const planChip = headerPlanLine(headerPlan)
  return (
    <div className="today">
      <header className="thead">
        <div>
          <h1>{hello}.</h1>
          <p className="muted">
            {T.dueLine(data.due_total, deckDue)}
            {data.streak ? ` · ${data.streak}-day streak` : ''}{data.today ? ` · ${data.today} right answers today` : ''}
          </p>
          {cramDays !== null ? (
            <span className="mock-badge exam-countdown-chip" title="Days left until your exam" aria-label={"Exam countdown: " + (cramExam ?? "your exam") + (cramDays === 0 ? " is today" : " in " + cramDays + (cramDays === 1 ? " day" : " days"))}>
              {(cramExam ?? "Exam") + " \u00b7 " + (cramDays === 0 ? "today" : cramDays + (cramDays === 1 ? " day" : " days"))}
            </span>
          ) : null}
          <div className="mockchips">
            <button className="mock-badge" onClick={() => { suppressHide.current = Date.now() + 1200; jumpTo(MOCK_CARD_INDEX); setActiveChip(MOCK_CARD_INDEX) }} title="Jump to the Mock test card">
              Mock test
            </button>
            {lastMock ? <span className="mock-last" aria-live="polite" title="Latest mock test result">{lastMock}</span> : null}
            {mockStreak ? <span className="mock-streak" aria-live="polite" title="Consecutive days with a mock test">{mockStreak}</span> : null}
            {mockTrend ? <span className="mock-trend" aria-live="polite" title="Mock score trend since the first attempt">{mockTrend}</span> : null}
          </div>
          {planChip ? (
            <button className="mock-badge plan-line" title="Jump to the full plan" aria-label={planChip} onClick={() => document.getElementById("planner")?.scrollIntoView({ behavior: "smooth" })}>
              {planChip}
            </button>
          ) : null}
        </div>
        <div className="tactions">
        <button className="theme-btn" aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"} onClick={() => { const next = toggleTheme(theme); setTheme(next); applyTheme(next) }}>
          {theme === "dark" ? <Sun aria-hidden="true" size={16} /> : <Moon aria-hidden="true" size={16} />}
        </button>

        {flowDue > 0 && <button className="btn primary" onClick={onReview}><Repeat aria-hidden="true" size={16} /> {T.reviewNow(flowDue)}</button>}
        {examable.length > 0 && (
          <button className="btn" onClick={() => onExam(examable.map((c) => c.id))}><Timer aria-hidden="true" size={16} /> Start a timed test</button>
        )}
        </div>
      </header>
      <div className="tkeys" role="group" aria-label="Today shortcuts, tappable on touch screens">
        {todayShortcuts(data.due_total, examable.length).map((s) => (
          <button key={s.key} className="tkey" disabled={!s.enabled || busy}
            onClick={() => (s.key === 'r' ? onReview() : s.key === 'n' ? input.current?.click() : s.key === '1-9' ? (suppressHide.current = Date.now() + 1200, jumpTo(0), setActiveChip(0)) : onExam(examable.map((c) => c.id)))}>
            <kbd>{s.key}</kbd>
            {s.label}
          </button>
        ))}
      </div>
      <nav className={"jumpnav" + (navHidden ? " jumpnav-hidden" : "")} aria-label="Jump to a desk card">
        {sarvamCards.map((_card, i) => (
          <button key={i} className={"jumpchip" + (activeChip === i ? " active" : "")} aria-current={activeChip === i ? 'true' : undefined} onClick={() => { suppressHide.current = Date.now() + 1200; jumpTo(i); setActiveChip(i) }} title={shortcutTitle(i)}>{JUMP_LABELS[i] ?? 'Card'}{chipDueFlag(JUMP_LABELS[i], deckDue) !== null && <span className="chipdue" aria-label={deckDue + ' flashcards due today'}>{deckDue}</span>}</button>
        ))}
      </nav>
      {firstVisit && !tourAuto && (
        <div className="firstvisit">
          <div>
            <strong>New here?</strong>
            <p className="muted small">The desk ships with mock study data, no signup and no API key. Tap <b>Start tour</b>: one click walks you through everything.</p>
          </div>
          <div>
            <button className="btn" onClick={() => { window.dispatchEvent(new CustomEvent("mt:tour-start")); try { localStorage.setItem('mt-first-visit', '1') } catch { /* private mode */ } setFirstVisit(false) }}>Start tour</button>{' '}
            <button className="btn" onClick={() => { try { localStorage.setItem('mt-first-visit', '1') } catch { /* private mode */ } setFirstVisit(false) }}>Got it</button>
          </div>
        </div>
      )}
      <ShortcutSheet dueTotal={data.due_total} examable={examable.length} />
      <div className="ed-strip">
        {overnight ? (
          <>
            <div>
              <span className="ed-kicker">Pre-compiled overnight session</span>
              <strong>{overnight.chapter} · {overnight.target_idea}</strong>
              <p className="muted">{overnight.lab.hook} ({overnight.lab.minutes} min · X-Ray + Break-It-First Lab + Radar pre-compiled)</p>
            </div>
            <button type="button" className="btn primary" onClick={() => onOpen(overnight.doc_id)}>Launch Stage →</button>
          </>
        ) : (
          <>
            <div>
              <span className="ed-kicker">Overnight study director</span>
              <strong>Pre-compile your next interactive session</strong>
              <p className="muted">Builds your X-Ray probes, Break-It-First JSX lab, Voice Director script, and Formula DAG ahead of time.</p>
            </div>
            <button type="button" className="btn" disabled={prepping} onClick={() => { setPrepping(true); api.overnightPrepare().then((r) => { setOvernight(r.session); setPrepping(false) }).catch(() => setPrepping(false)) }}>
              {prepping ? 'Compiling…' : 'Pre-Compile Now'}
            </button>
          </>
        )}
      </div>

      {(() => {
        const nextChap = data.chapters.find((c) => c.next) ?? data.chapters[0]
        if (!data.due_total && !nextChap) return null
        const { flow: upFlow, deck: upDeck } = flowDues(data)
        const title = upNextTitle(data.due_total, upFlow, upDeck, nextChap)
        return (
          <section className="nextblock">
            <div>
              <span className="nblabel">{T.upNextLabel}</span>
              <strong>{title}</strong>
            </div>
            <button className="btn primary" onClick={() => (upFlow > 0 ? onReview() : onOpen(nextChap.id))}>
              {upFlow > 0 ? <><Repeat aria-hidden="true" size={15} /> {T.startNow}</> : <>{T.openChapter} <ArrowRight aria-hidden="true" size={15} /></>}
            </button>

            {upDeck > 0 && (
              <button className="btn" onClick={() => { suppressHide.current = Date.now() + 1200; jumpTo(FLASHCARDS_CARD_INDEX); setActiveChip(FLASHCARDS_CARD_INDEX) }}>
                <Repeat aria-hidden="true" size={15} /> {deckReviewCta(upDeck)}
              </button>
            )}
          </section>
        )
      })()}

      {ins?.letter && letterOpen && (
        <motion.section className="letter" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <div className="ch2"><Mail aria-hidden="true" size={16} /><h3>A note from your teacher</h3>
            <button className="icon" aria-label="Dismiss" onClick={() => { setLetterOpen(false); api.dismissLetter().catch(() => {}) }}><X aria-hidden="true" size={15} /></button></div>
          <Md>{ins.letter.text}</Md>
        </motion.section>
      )}
      <Planner onReview={onReview} onAsk={onAsk} />
      {ins && <Garden data={ins.garden} onReview={onReview} onLearn={(id, idea) => onAsk(id, `Let's learn "${idea}" now.`)} />}

      <div className="tgrid">
        <section className="tcol">
          <h2>Your chapters</h2>
          {data.chapters.length === 0 && <p className="empty">Your shelf is empty. Drop a PDF below to build your first chapter.</p>}
          {data.chapters.map((c, i) => (
            <motion.button key={c.id} className="plan" onClick={() => onOpen(c.id)} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.25 }}>
              <span className="ring" style={{ '--p': c.map_total ? (c.map_mastered / c.map_total) * 100 : 0 } as React.CSSProperties}><i>{c.map_total ? `${c.map_mastered}/${c.map_total}` : '–'}</i></span>
              <span className="pt">
                <small>{c.subject}</small>
                <b>{c.chapter}</b>
                <span>{c.next ? <>Next: {c.next}</> : c.map_total ? 'Every concept mastered'
                  : c.map_error ? <span className="mapfail" title={c.map_error} onClick={(e) => { e.stopPropagation(); api.remap(c.id).catch(() => {}); setTimeout(onUploaded, 2500) }}>Mapping paused · tap to retry</span> : 'Mapping the chapter…'}</span>
              </span>
              <span className="pmeta">
                {c.due > 0 && <em><Repeat aria-hidden="true" size={12} /> {c.due} due</em>}
                {c.mistakes > 0 && <em className="bad"><TriangleAlert aria-hidden="true" size={12} /> {c.mistakes}</em>}
                {(() => { const chip = subjectAccuracyChip(mockHist, c.subject); return chip ? <em title="Mock accuracy in this subject">{chip}</em> : null })()}
                <ArrowRight aria-hidden="true" size={16} />
              </span>
            </motion.button>
          ))}
          <button className="plan add" onClick={() => input.current?.click()}>
            <span className="ring add"><Plus aria-hidden="true" size={16} /></span>
            <span className="pt"><b>{busy ? 'Adding…' : T.newChapter}</b><span>{T.newChapterHint}</span></span>
          </button>
          <input ref={input} aria-label="Upload PDFs" type="file" accept="application/pdf" multiple hidden onChange={(e) => upload(e.target.files)} />
          {sarvamCards.map((Card, i) => (
            <div key={i} id={jumpId(i)} className="jump-anchor">
              <CardSlot>
                <Suspense fallback={<CardSkeleton />}>
                  <Card />
                </Suspense>
              </CardSlot>
            </div>
          ))}

          <h2>Weak spots</h2>
          {!data.weak.length && !data.shaky.length && <p className="muted small">Nothing yet. As you learn, the ideas you trip on collect here with a one-tap fix.</p>}
          {data.weak.map((w) => (
            <div key={w.doc_id + w.name} className="weak">
              <div><b>{w.name}</b><small>{w.chapter} · seen {w.count}×{w.evidence ? ` · “${w.evidence.slice(0, 70)}”` : ''}</small></div>
              <button className="btn" onClick={() => onAsk(w.doc_id, `Help me fix this misconception: ${w.name}`)}>Fix this</button>
            </div>
          ))}
          {data.shaky.map((w) => (
            <div key={w.doc_id + w.concept} className="weak">
              <div><b>{w.concept}</b><small>{w.chapter} · mastery {Math.round(w.p * 100)}%</small></div>
              <button className="btn" onClick={() => onAsk(w.doc_id, `I'm shaky on ${w.concept}. Rebuild it for me from intuition and test me.`)}>Strengthen</button>
            </div>
          ))}
        </section>

        <aside className="tcol side2">
          <GoalPanel docId={data.chapters[0]?.id ?? null} goal={goal} onChange={onGoal}
            example={T.goalExample({ chapter: data.chapters[0]?.chapter, next: data.chapters[0]?.next })} />
          {ins && ins.calibration.total > 0 && <Calibration c={ins.calibration} />}
          {ins?.patterns?.patterns.length ? (
            <section className="card2">
              <div className="ch2"><Route aria-hidden="true" size={16} /><h3>Habits to fix</h3></div>
              {ins.patterns.patterns.map((p) => (
                <div key={p.name} className="habit">
                  <b>{p.name}</b><small>{p.why}</small><p>{p.fix}</p>
                  <button className="btn" onClick={() => onAsk(p.doc_id, p.drill)}>Drill this</button>
                </div>
              ))}
            </section>
          ) : null}
          <section className="card2">
            <div className="ch2"><Trophy aria-hidden="true" size={16} /><h3>This week</h3></div>
            <div className="bars">
              {data.week.map((w, i) => (
                <div key={w.day} className="bar1" title={`${w.right} right · ${w.messages} messages`}>
                  <motion.i initial={{ height: 0 }} animate={{ height: `${Math.max(4, (w.right / max) * 100)}%` }} transition={{ delay: 0.05 * i, duration: 0.5, ease: [0.23, 1, 0.32, 1] }} />
                  <span>{w.label}</span>
                </div>
              ))}
            </div>
            <p className="muted small">Bars show right answers per day.</p>
          </section>
          {data.tags.length > 0 && (
            <section className="card2">
              <div className="ch2"><Target aria-hidden="true" size={16} /><h3>Why answers go wrong</h3></div>
              {data.tags.map((t) => (
                <div key={t.tag} className="tagrow"><span>{t.tag}</span><i style={{ width: `${(t.n / data.tags[0].n) * 100}%` }} /><b>{t.n}</b></div>
              ))}
            </section>
          )}
          <p className="muted small streakline"><Flame aria-hidden="true" size={13} /> Study a little every day to keep your streak.</p>
        </aside>
      </div>
    </div>
  )
}

/** "I have 40 minutes": a session built from what is due, what is next and which CTS questions you are ready for. */
function Planner({ onReview, onAsk }: { onReview: () => void; onAsk: (docId: number, text: string) => void }) {
  const [plan, setPlan] = useState<SessionPlan | null>(null)
  const [done, setDone] = useState<number[]>([])
  return (
    <section id="planner" className="planner">
      <div className="ch2"><Clock aria-hidden="true" size={16} /><h3>{T.planTitle}</h3><span className="muted small">{T.planHint}</span>
        {[20, 40, 60, 90].map((m) => <button key={m} className={`btn ${plan?.minutes === m ? 'primary' : ''}`} onClick={() => { setDone([]); api.plan(m).then(setPlan).catch(() => {}) }}>{m} min</button>)}
      </div>
      {plan && (plan.steps.length ? (
        <ol className="psteps">
          {plan.steps.map((s, i) => (
            <li key={i} className={done.includes(i) ? 'done' : ''}>
              <span className="pm">{s.minutes} min</span><span className="pt">{s.text}</span>
              <button className="btn primary" onClick={() => { setDone((d) => [...d, i]); if (s.kind === 'review') onReview(); else if (s.doc_id && s.ask) onAsk(s.doc_id, s.ask) }}>Start</button>
            </li>
          ))}
          {plan.spare > 0 && <li className="spare"><span className="pm">{plan.spare} min</span><span className="pt">Spare: ask your teacher anything, or take a break.</span></li>}
        </ol>
      ) : <p className="muted small">Nothing to plan yet: add a chapter and start learning.</p>)}
    </section>
  )
}

/** Sure vs guessing, and what it means under JEE marking (+4 / -1). */
function Calibration({ c }: { c: Insights['calibration'] }) {
  const row = (k: string, label: string) => {
    const v = c.by[k]
    if (!v) return null
    return <div key={k} className="tagrow"><span>{label}</span><i style={{ width: `${v.rate * 100}%` }} /><b>{Math.round(v.rate * 100)}%</b></div>
  }
  return (
    <section className="card2">
      <div className="ch2"><Gauge aria-hidden="true" size={16} /><h3>How sure vs how right</h3></div>
      {row('sure', `${T.sure.sure} (${c.by.sure?.n ?? 0})`)}{row('unsure', `${T.sure.unsure} (${c.by.unsure?.n ?? 0})`)}{row('guess', `${T.sure.guess} (${c.by.guess?.n ?? 0})`)}
      <p className="muted small">{c.advice ?? 'Tell your teacher how sure you are when you answer; after a few answers this shows whether guessing pays under JEE marking.'}</p>
    </section>
  )
}

/* ---------------- timed exam ---------------- */
type ExamQ = { id: number; doc_id: number; chapter_doc: number; page: number; label: string; text: string; options: string[]; format: string; concept: string }
type ExamResult = { score: number; max: number; results: (ExamQ & { given: string; answer: string; explain: string; right: boolean | null; points: number })[] }

export function ExamView({ exam, onExit, onDiscuss }: {
  exam: { id: number; minutes: number; questions: ExamQ[] }; onExit: () => void; onDiscuss: (docId: number, text: string) => void
}) {
  const [i, setI] = useState(0)
  const [ans, setAns] = useState<Record<string, string>>({})
  const [left, setLeft] = useState(exam.minutes * 60)
  const [res, setRes] = useState<ExamResult | null>(null)
  const times = useRef<Record<string, number>>({})
  const since = useRef(Date.now())
  useEffect(() => {
    if (res) return
    const t = setInterval(() => setLeft((s) => s - 1), 1000)
    return () => clearInterval(t)
  }, [res])
  const q = exam.questions[i]
  const track = () => { times.current[q.id] = (times.current[q.id] ?? 0) + (Date.now() - since.current) / 1000; since.current = Date.now() }
  const go = (n: number) => { track(); setI(n) }
  const submit = async () => { track(); setRes(await api.submitExam(exam.id, ans, times.current)) }
  useEffect(() => { if (left <= 0 && !res) submit() })  // time up

  if (res) {
    return (
      <div className="exam">
        <div className="exhead"><h2>Test result</h2><button className="btn" onClick={onExit}>Back to desk</button></div>
        <div className="score"><b>{res.score}</b><span>/ {res.max}</span><small>+4 right · −1 wrong · 0 skipped</small></div>
        {res.results.map((r, k) => (
          <article key={r.id} className={`exres ${r.right ? 'ok' : r.right === false ? 'bad' : 'skip'}`}>
            <header><span>Q{k + 1} · {r.label} · {r.concept}</span><em>{r.points > 0 ? '+4' : r.points < 0 ? '−1' : '0'}</em></header>
            <Md>{r.text}</Md>
            <p className="yours"><b>You:</b> {r.given || 'skipped'} · <b>Answer:</b> {r.answer}</p>
            {r.explain && <details><summary>Solution</summary><Md>{r.explain}</Md></details>}
            {!r.right && <button className="link" onClick={() => onDiscuss(r.chapter_doc, `I got this test question wrong, help me understand it: ${r.label} — ${r.text.slice(0, 300)}`)}>Go over this with my teacher</button>}
          </article>
        ))}
      </div>
    )
  }
  const mm = String(Math.max(0, Math.floor(left / 60))).padStart(2, '0')
  const ss = String(Math.max(0, left % 60)).padStart(2, '0')
  return (
    <div className="exam">
      <div className="exhead">
        <h2>Timed test</h2>
        <span className={`extime ${left < 120 ? 'low' : ''}`}><Clock aria-hidden="true" size={15} /> {mm}:{ss}</span>
        <button className="btn primary" onClick={submit}>Submit</button>
      </div>
      <div className="dots">
        {exam.questions.map((x, k) => (
          <button key={x.id} className={`${k === i ? 'on' : ''} ${ans[x.id] ? 'done' : ''}`} onClick={() => go(k)}>{k + 1}</button>
        ))}
      </div>
      <motion.div key={q.id} className="exq" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }}>
        <small>{q.label} · {q.concept}</small>
        <Md>{q.text}</Md>
        {q.format === 'mcq' ? (
          <div className="qopts">
            {(q.options.length ? q.options : ['A', 'B', 'C', 'D']).map((o, k) => {
              const L = 'ABCD'[k]
              const on = (ans[q.id] ?? '').includes(L)
              return (
                <button key={k} className={`qopt ${on ? 'right' : ''}`} aria-pressed={on} onClick={() => setAns((a) => ({ ...a, [q.id]: on ? (a[q.id] ?? '').replace(L, '') : (a[q.id] ?? '') + L }))}>
                  <span className="k">{L}</span><Md inline>{o.replace(/^\(?[A-D][).:]\s*/, '')}</Md>
                </button>
              )
            })}
            <p className="muted small">Tap more than one if it's multi-correct.</p>
          </div>
        ) : (
          <input className="exin" value={ans[q.id] ?? ''} placeholder="Your answer (a number or expression)" onChange={(e) => setAns((a) => ({ ...a, [q.id]: e.target.value }))} />
        )}
        <a className="link" href={`/api/doc/${q.doc_id}/page/${q.page}/image`} target="_blank" rel="noreferrer">See the original page</a>
        <div className="exnav">
          <button className="btn" disabled={i === 0} onClick={() => go(i - 1)}>Previous</button>
          {i < exam.questions.length - 1 ? <button className="btn primary" onClick={() => go(i + 1)}>Next</button> : <button className="btn primary" onClick={submit}>Submit test</button>}
        </div>
      </motion.div>
    </div>
  )
}
