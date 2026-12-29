import { useEffect, useRef, useState } from "react"
import { Clapperboard, ChevronLeft, ChevronRight, X } from "lucide-react"
import { JUMP_LABELS, jumpTo } from "./jumpnav"

/** Guided demo tour: a judge-speed walkthrough of the desk's flashiest stops.
 *  Keyless and client-only: it scrolls to real sections on the live desk and
 *  captions what a 60-second demo shows. No API, no key, no network calls. */
export type TourStep = { find: string; title: string; body: string }

export const DEMO_TOUR_STEPS: TourStep[] = [
  {
    find: "sel:.thead h1",
    title: "The desk plans your session",
    body: "Review, practice and teach minutes are budgeted before you start, and due cards never wait behind new material.",
  },
  {
    find: "Session composer",
    title: "Compose a session in one tap",
    body: "Say how long you have and the composer splits it across recall, practice and teach steps for every topic.",
  },
  {
    find: "Boss battle",
    title: "Boss battle",
    body: "A timed quiz run: 8 questions, 3 lives, a combo multiplier that grows with every correct answer, instant feedback.",
  },
  {
    find: "Mock test",
    title: "Take a mock test",
    body: "One tap runs a full mock: questions appear, answers get graded, and your weakest subject shows up with a drill that targets it.",
  },

  {
    find: "Voice answer",
    title: "Answer out loud",
    body: "The voice card runs the same drill without a keyboard: speak the answer, it transcribes what you said and grades it like any other card.",
  },

  {
    find: "Study streak",
    title: "The deck has a pulse",
    body: "Streak, 7-day recall and deck readiness update live from the spaced-repetition schedule as you grade cards.",
  },
  {
    find: "Deck backup",
    title: "Your data is yours",
    body: "One tap downloads every card, grade and schedule state as JSON. No lock-in, no account needed.",
  },
  {
    find: "Deck stats",
    title: "One command, no setup",
    body: "git clone, then ./demo.sh. Mock data included, no signup, no API key. That is the whole onboarding.",
  },
]

/** Pure so the intro copy tracks the step count when the tour grows (card 95 made it 8). */
export function tourStopCopy(n: number): string {
  return `A judge-speed walkthrough of the desk in ${n} stops: highlight plus caption, zero setup.`
}

/** Pure step navigation so the tour logic is testable without a DOM. */
export function tourStart(): number {
  return 0
}

export function tourNext(step: number | null, n: number): number | null {
  if (step === null) return 0
  return step + 1 >= n ? null : step + 1
}

export function tourPrev(step: number | null): number | null {
  if (step === null || step <= 0) return null
  return step - 1
}

/** Autostart decision for the guided tour: a first visit (no stored opt-out value) opens the
 *  tour by itself; a stored value, or storage that throws (private mode), keeps it closed.
 *  Pure so the decision tests without a DOM. */
export function tourAutoStart(seenValue: string | null, storageOk = true): boolean {
  return storageOk && seenValue === null
}

export function findTarget(text: string): HTMLElement | null {
  if (text.startsWith("sel:")) return document.querySelector<HTMLElement>(text.slice(4))
  const nodes = document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, strong, .cheat-head, [data-tour]")
  for (const el of Array.from(nodes)) {
    if (el.closest("[data-tour=\"demo-tour\"]")) continue
    if ((el.textContent || "").toLowerCase().includes(text.toLowerCase())) return el
  }
  return null
}

/** Index of the Mock test card in the desk jump-nav; the end-card CTA jumps there. */
export function mockCardIndex(): number {
  return JUMP_LABELS.findIndex((l) => l === "Mock test")
}

export function SarvamDemoTour() {
  const [step, setStep] = useState<number | null>(null)
  const lastMark = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const onStart = () => setStep(tourStart())
    window.addEventListener("mt:tour-start", onStart)
    return () => window.removeEventListener("mt:tour-start", onStart)
  }, [])
  // Autostart: the 60-second judge path opens itself on a first visit. Any stored
  // mt-first-visit value (start banner used, tour closed before) keeps it shut; the
  // marker is written the moment the autostart fires, so returning visitors never see it.
  useEffect(() => {
    let openIt = false
    try { openIt = tourAutoStart(localStorage.getItem("mt-first-visit")) } catch { openIt = false }
    if (!openIt) return
    const t = window.setTimeout(() => {
      let stillFirst = false
      try { stillFirst = tourAutoStart(localStorage.getItem("mt-first-visit")) } catch { stillFirst = false }
      if (!stillFirst) return
      try { localStorage.setItem("mt-first-visit", "1") } catch { /* private mode */ }
      window.dispatchEvent(new CustomEvent("mt:tour-autostart"))
      setStep(tourStart())
    }, 700)
    return () => window.clearTimeout(t)
  }, [])

  const clearMark = () => {
    if (lastMark.current) {
      lastMark.current.style.outline = ""
      lastMark.current.style.boxShadow = ""
      lastMark.current.style.borderRadius = ""
      lastMark.current = null
    }
  }

  useEffect(() => {
    if (step === null) {
      clearMark()
      return
    }
    clearMark()
    const target = findTarget(DEMO_TOUR_STEPS[step].find)
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" })
      target.style.outline = "2px solid #7c3aed"
      target.style.boxShadow = "0 0 0 6px rgba(124,58,237,0.25)"
      target.style.borderRadius = "8px"
      lastMark.current = target
    }
    return clearMark
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  const open = step !== null
  const current = open ? DEMO_TOUR_STEPS[step] : null
  const last = DEMO_TOUR_STEPS.length - 1
  return (
    <div className="card demo-tour" data-tour="demo-tour">
      <div className="cheat-head">
        <Clapperboard size={18} aria-hidden="true" />
        <h3>Demo tour</h3>
      </div>
      <p className="muted">{tourStopCopy(DEMO_TOUR_STEPS.length)}</p>
      {!open && (
        <button className="btn" type="button" aria-label="Start the 60-second demo tour" onClick={() => setStep(tourStart())}>
          Start 60-second tour
        </button>
      )}
      {open && current && (
        <div
          className="tour-bar"
          role="dialog"
          aria-label="Demo tour"
          style={{
            position: "fixed",
            left: 16,
            right: 16,
            bottom: 16,
            zIndex: 60,
            display: "flex",
            gap: 12,
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderRadius: 12,
            background: "rgba(17,17,27,0.94)",
            color: "#f5f3ff",
            boxShadow: "0 10px 30px rgba(0,0,0,0.35)",
            maxWidth: 720,
            margin: "0 auto",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: "block", fontSize: 14 }}>
              {step + 1}/{DEMO_TOUR_STEPS.length} · {current.title}
            </strong>
            <span style={{ fontSize: 13, opacity: 0.85 }}>{current.body}</span>
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <button
              className="btn"
              type="button"
              aria-label="Previous tour stop"
              disabled={step === 0}
              onClick={() => setStep(tourPrev(step))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              className="btn"
              type="button"
              aria-label={step === last ? "Finish the demo tour" : "Next tour stop"}
              onClick={() => setStep(tourNext(step, DEMO_TOUR_STEPS.length))}
            >
              {step === last ? "Finish" : "Next"}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            {step === last && (
              <button
                className="btn"
                type="button"
                aria-label="Try the mock test"
                onClick={() => {
                  setStep(null)
                  const i = mockCardIndex()
                  if (i >= 0) window.setTimeout(() => jumpTo(i), 0)
                }}
              >
                Try the mock test
              </button>
            )}
            <button className="btn" type="button" aria-label="Close the demo tour" onClick={() => setStep(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
