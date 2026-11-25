/** Document editing on BlockNote (open-source Notion-style editor). Markdown in, Markdown out. */
import { useEffect } from 'react'
import { useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'

export function DocEditor({ markdown, onChange }: { markdown: string; onChange: (md: string) => void }) {
  const editor = useCreateBlockNote()
  useEffect(() => {
    let alive = true
    ;(async () => {
      const blocks = await editor.tryParseMarkdownToBlocks(markdown)
      if (alive) editor.replaceBlocks(editor.document, blocks)
    })()
    return () => { alive = false }
    // load once per document
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <BlockNoteView editor={editor} theme="light" className="bn"
      onChange={async () => onChange(await editor.blocksToMarkdownLossy(editor.document))} />
  )
}
