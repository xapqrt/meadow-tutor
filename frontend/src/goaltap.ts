/** Tap-to-fill for the Today-goal empty state (MT-0730-01): a tap on the
 *  example chip fills the goal input; text the student already typed wins. */
export function goalTapFill(current: string, example: string): string {
  return current.trim() ? current : example
}
