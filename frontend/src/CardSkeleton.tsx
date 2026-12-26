/** Shimmer placeholder a Sarvam card shows while its code chunk loads. */
export function CardSkeleton() {
  return (
    <div className="cardskel" aria-hidden="true">
      <span className="cardskel-line w60" />
      <span className="cardskel-line w90" />
      <span className="cardskel-line w75" />
    </div>
  )
}
