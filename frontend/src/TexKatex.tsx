import 'katex/dist/katex.min.css'
import katex from 'katex'
import { bareTex } from './Tex'

export function Tex({ children, display }: { children: string; display?: boolean }) {
  let html = ''
  try {
    html = katex.renderToString(bareTex(children ?? ''), { displayMode: !!display, throwOnError: false })
  } catch {
    html = children
  }
  return <span className={display ? 'tex display' : 'tex'} dangerouslySetInnerHTML={{ __html: html }} />
}
