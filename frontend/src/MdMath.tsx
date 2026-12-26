import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import rehypeKatex from 'rehype-katex'
import { mdComponents } from './Md'

/** The maths half of Md, split out so katex + rehype-katex stay out of the eager bundle. */
export function MdMath({ src, setZoom }: { src: string; setZoom: (s: string | null) => void }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkMath, remarkGfm]} rehypePlugins={[rehypeKatex]} components={mdComponents(setZoom)}>
      {src}
    </ReactMarkdown>
  )
}
