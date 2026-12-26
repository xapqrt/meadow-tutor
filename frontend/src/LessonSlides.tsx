/**
 * Editorial drafting controls for browsing Lesson Slides:
 * - Compact bar with ◀ / ▶ arrows, "Slide X of Y" counter, overview toggle, "New slide" badge, and "Back to live"
 * - Optional horizontal overview strip to jump directly to any slide
 * - Quiet read-only context header shown above a past slide (title, timestamp, student question that led to it)
 */
import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react'
import { formatSlideTimestamp, type Slide } from './slides'

export function LessonSlidesBar({
  slides,
  activeIndex,
  isBrowsingPast,
  newSlideCount,
  liveIncoming = false,
  overviewOpen,
  onPrev,
  onNext,
  onJump,
  onBackToLive,
  onToggleOverview,
}: {
  slides: readonly Slide[]
  activeIndex: number
  isBrowsingPast: boolean
  newSlideCount: number
  liveIncoming?: boolean
  overviewOpen: boolean
  onPrev: () => void
  onNext: () => void
  onJump: (index: number) => void
  onBackToLive: () => void
  onToggleOverview: () => void
}) {
  const activeThumbRef = useRef<HTMLButtonElement | null>(null)
  const total = slides.length

  useEffect(() => {
    if (overviewOpen && activeThumbRef.current?.scrollIntoView) {
      activeThumbRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    }
  }, [overviewOpen, activeIndex])

  if (total === 0) return null

  const current = slides[activeIndex] ?? slides[total - 1]
  const canPrev = activeIndex > 0
  const canNext = isBrowsingPast
  const showNewBadge = isBrowsingPast && (newSlideCount > 0 || liveIncoming)
  const newLabel = newSlideCount > 1 ? `${newSlideCount} new slides` : 'New slide'

  return (
    <div className="ls-wrap" data-testid="lesson-slides">
      <div className="ls-bar" role="region" aria-label="Lesson slides">
        <div className="ls-nav-group">
          <button
            type="button"
            className="ls-arrow"
            data-testid="slide-prev"
            disabled={!canPrev}
            onClick={onPrev}
            title="Previous slide (←)"
            aria-label="Previous slide"
          >
            <ChevronLeft aria-hidden="true" size={14} />
          </button>
          <button
            type="button"
            className="ls-arrow"
            data-testid="slide-next"
            disabled={!canNext}
            onClick={onNext}
            title={activeIndex === total - 2 ? 'Next slide · return to live (→)' : 'Next slide (→)'}
            aria-label={activeIndex === total - 2 ? 'Next slide and return to live' : 'Next slide'}
          >
            <ChevronRight aria-hidden="true" size={14} />
          </button>
          <span className="ls-counter" data-testid="slide-counter" aria-live="polite">
            Slide {activeIndex + 1} of {total}
          </span>
          {total > 1 && (
            <button
              type="button"
              className={`ls-overview-btn${overviewOpen ? ' is-on' : ''}`}
              data-testid="slide-overview-toggle"
              aria-expanded={overviewOpen}
              aria-label="Toggle slide overview"
              title="Browse all slides"
              onClick={onToggleOverview}
            >
              <LayoutGrid aria-hidden="true" size={13} />
            </button>
          )}
        </div>

        <div className="ls-meta-group">
          {!isBrowsingPast && current && (
            <span className="ls-current-title" title={current.title}>
              <span className="ls-live-dot" aria-hidden="true" />
              <span className="ls-title-text">{current.title}</span>
            </span>
          )}

          {showNewBadge && (
            <button
              type="button"
              className="ls-new-badge"
              data-testid="slide-new-badge"
              onClick={onBackToLive}
              title="Jump to the new teacher slide"
            >
              <span className="ls-new-dot" aria-hidden="true" />
              {newLabel}
            </button>
          )}

          {isBrowsingPast && (
            <button
              type="button"
              className="ls-back-live"
              data-testid="slide-back-live"
              onClick={onBackToLive}
              title="Return to the live lesson"
            >
              Back to live
            </button>
          )}
        </div>
      </div>

      {overviewOpen && total > 1 && (
        <div className="ls-strip" role="list" aria-label="All lesson slides" data-testid="slide-overview-strip">
          {slides.map((slide, i) => {
            const isActive = i === activeIndex
            const isLiveCard = slide.isLatest && !isBrowsingPast
            return (
              <button
                key={slide.id}
                ref={isActive ? activeThumbRef : null}
                type="button"
                role="listitem"
                data-testid={`slide-thumb-${i}`}
                aria-current={isActive ? 'step' : undefined}
                className={`ls-thumb${isActive ? ' is-active' : ''}${slide.isLatest ? ' is-latest' : ''}`}
                onClick={() => onJump(i)}
                title={slide.title}
              >
                <span className="ls-thumb-head">
                  <span className="ls-thumb-num">{i + 1}</span>
                  {slide.isLatest && <span className={`ls-thumb-tag${isLiveCard ? ' is-live' : ''}`}>Live</span>}
                </span>
                <span className="ls-thumb-title">{slide.title}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function PastSlideHeader({
  slide,
  total,
}: {
  slide: Slide
  total: number
}) {
  const when = formatSlideTimestamp(slide.ts)

  return (
    <div className="ls-past-head" data-testid="past-slide-header">
      <div className="ls-past-top">
        <span className="ls-past-kicker">
          Slide {slide.index + 1} · {slide.title}
        </span>
        <span className="ls-past-flags">
          {when && <span className="ls-past-time">{when}</span>}
          <span className="ls-readonly-tag" title="Past slides are read-only">
            Past slide · {slide.index + 1}/{total}
          </span>
        </span>
      </div>
      {slide.studentPrompt && (
        <p className="ls-past-prompt" data-testid="past-slide-prompt">
          <span className="ls-past-prompt-label">You asked</span>
          <q>{slide.studentPrompt}</q>
        </p>
      )}
    </div>
  )
}
