import katex from 'katex'

/** Pure LaTeX (formula fields in teaching tools). Delimiters the model sometimes adds ("$x^{n-1}$") are stripped:
 *  inside KaTeX a "$" is an error. */
export const bareTex = (s: string) => s.trim().replace(/^\\\(([\s\S]*)\\\)$/, '$1').replace(/^\\\[([\s\S]*)\\\]$/, '$1').replace(/^\${1,2}([\s\S]*?)\${1,2}$/, '$1').trim()

export function Tex({ children, display }: { children: string; display?: boolean }) {
  let html = ''
  try {
    html = katex.renderToString(bareTex(children ?? ''), { displayMode: !!display, throwOnError: false })
  } catch {
    html = children
  }
  return <span className={display ? 'tex display' : 'tex'} dangerouslySetInnerHTML={{ __html: html }} />
}
