import { lazy, Suspense } from 'react'

/** Pure LaTeX (formula fields in teaching tools). Delimiters the model sometimes adds ("$x^{n-1}$") are stripped:
 *  inside KaTeX a "$" is an error. */
export const bareTex = (s: string) => s.trim().replace(/^\\\(([\s\S]*)\\\)$/, '$1').replace(/^\\\[([\s\S]*)\\\]$/, '$1').replace(/^\${1,2}([\s\S]*?)\${1,2}$/, '$1').trim()

/** Tex keeps its name and signature for every import site, but the katex-backed renderer lives in TexKatex
 *  and loads on first render only: eager files (Turn, TeachTools) no longer pull the katex chunk into the
 *  first-paint graph. Until it streams in the raw latex shows as a code line. */
const TexReal = lazy(() => import('./TexKatex').then((m) => ({ default: m.Tex })))

export function Tex({ children, display }: { children: string; display?: boolean }) {
  return (
    <Suspense fallback={<code className="tex-fallback">{bareTex(children ?? '')}</code>}>
      <TexReal display={display}>{children ?? ''}</TexReal>
    </Suspense>
  )
}
