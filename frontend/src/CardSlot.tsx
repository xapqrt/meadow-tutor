import React from 'react'
import { CardSkeleton } from './CardSkeleton'

/** Copy shown when a lazy Sarvam card chunk fails to load. */
export function slotErrorCopy(message?: string): string {
  return message
    ? `This card failed to load (${message}). Tap Retry to load it again.`
    : 'This card failed to load. Tap Retry to load it again.'
}

/** Friendly per-card error state with a one-tap retry. */
export function SlotErrorCard({ message, onRetry }: { message?: string; onRetry: () => void }) {
  return (
    <div className="card slot-error" role="alert">
      <p>{slotErrorCopy(message)}</p>
      <button className="btn" type="button" onClick={onRetry}>
        Retry
      </button>
    </div>
  )
}

/**
 * Error boundary for one lazy card slot: a failed chunk shows a friendly card
 * with Retry instead of a blank hole, and Retry remounts the lazy child so the
 * import fires again.
 */
export class CardSlot extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; attempt: number }
> {
  state = { error: null as Error | null, attempt: 0 }

  static getDerivedStateFromError(error: Error) {
    return { error, attempt: 0 }
  }

  private retry = () => {
    this.setState((s) => ({ error: null, attempt: s.attempt + 1 }))
  }

  render() {
    if (this.state.error) {
      return <SlotErrorCard message={this.state.error.message} onRetry={this.retry} />
    }
    return (
      <div key={this.state.attempt} className="cardslot">
        {this.props.children}
      </div>
    )
  }
}
