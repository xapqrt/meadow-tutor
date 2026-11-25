/** Mind maps on markmap (open source): an interactive, zoomable, collapsible map from a Markdown outline. */
import { useEffect, useRef } from 'react'
import { Transformer } from 'markmap-lib'
import { Markmap } from 'markmap-view'

type Node = { label: string; note?: string; children?: Node[] }
const toMd = (n: Node, depth = 0): string =>
  `${'  '.repeat(depth)}- ${n.label}${n.note ? ` — ${n.note}` : ''}\n` + (n.children ?? []).map((c) => toMd(c, depth + 1)).join('')

const transformer = new Transformer()

export function MarkMap({ root }: { root: Node }) {
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (!svg.current) return
    const { root: tree } = transformer.transform(`# ${root.label}\n` + (root.children ?? []).map((c) => toMd(c)).join(''))
    const mm = Markmap.create(svg.current, { duration: 300, maxWidth: 260, initialExpandLevel: 2,
      color: (n) => ['#2f7d4f', '#a0742a', '#2e6b5e', '#3f6f9a', '#7a5c8e', '#5c7f3a'][(n.state?.path?.split('.').length ?? 1) % 6] }, tree)
    return () => mm.destroy()
  }, [root])
  return <svg ref={svg} className="markmap" />
}
