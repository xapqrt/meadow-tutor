// mathjs is ~649 KB raw / 181 KB gzip, so it loads on first use only: Diagram asks for it the moment a
// variable slider moves, not at page load.
let cached: { compile: typeof import('mathjs').compile; evaluate: typeof import('mathjs').evaluate } | null = null

export async function mathjsEval() {
  if (!cached) cached = await import('mathjs')
  return cached
}
