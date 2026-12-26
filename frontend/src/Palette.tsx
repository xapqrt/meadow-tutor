/** Quick actions on cmdk (open source command menu): Cmd/Ctrl+K from anywhere. Typing also searches every chat. */
import { useEffect, useState } from 'react'
import { Command } from 'cmdk'
import { BookOpen, Bot, FilePlus2, FileUp, Home, MessageSquareText, Moon, Sparkles, Sun, Timer } from 'lucide-react'
import { api, type SearchHit } from './api'
import { T } from './copy'
import type { Chapter, Doc } from './types'

export function Palette({ chapters, doc, onClose, onOpen, onHome, onAgent, onAsk, onStudio, onUpload, onJump, onNewChapter, onTheme }: {
  chapters: Chapter[]; doc: Doc | null; onClose: () => void; onOpen: (id: number) => void; onHome: () => void
  onAgent: (task: string) => void; onAsk: (text: string) => void; onStudio: () => void; onUpload: () => void
  onJump: (docId: number, msgId: number) => void; onNewChapter: () => void; onTheme?: (t: 'meadow' | 'dark' | 'playful') => void
}) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  useEffect(() => {
    if (q.trim().length < 3) { setHits([]); return }
    const t = setTimeout(() => api.search(q).then(setHits).catch(() => setHits([])), 220)
    return () => clearTimeout(t)
  }, [q])
  const run = (f: () => void) => () => { onClose(); f() }
  return (
    <div className="palscrim" onClick={onClose}>
      <Command className="palette" label="Quick actions" onClick={(e) => e.stopPropagation()} loop>
        <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search your chats, open a chapter, or start a job…" />
        <Command.List>
          <Command.Empty>{q.trim().length >= 3 ? 'Nothing matches.' : 'Type to search.'}</Command.Empty>
          {hits.length > 0 && (
            <Command.Group heading="In your chats">
              {hits.map((h) => (
                <Command.Item key={h.msg_id} value={`hit ${h.msg_id} ${q}`} onSelect={run(() => onJump(h.doc_id, h.msg_id))}>
                  <MessageSquareText aria-hidden="true" size={15} /><span className="hit"><small>{h.chapter} · {h.role === 'student' ? 'you' : 'teacher'} · {new Date(h.ts * 1000).toLocaleDateString()}</small>{h.snippet}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
          <Command.Group heading="Create">
            <Command.Item value="new chapter upload pdf module cts" onSelect={run(onNewChapter)}><FilePlus2 aria-hidden="true" size={15} /><span className="hit"><b>New chapter</b><small>{T.newChapterHint}</small></span></Command.Item>
          </Command.Group>
          <Command.Group heading="Go to">
            <Command.Item onSelect={run(onHome)}><Home aria-hidden="true" size={15} /> {T.desk}</Command.Item>
            {chapters.map((c) => <Command.Item key={c.id} value={`chapter ${c.chapter}`} onSelect={run(() => onOpen(c.id))}><BookOpen aria-hidden="true" size={15} /> {c.chapter}</Command.Item>)}
          </Command.Group>
          {doc && (  // only offered inside a chapter (they used to show greyed out on the desk)
            <Command.Group heading="New">
              <Command.Item onSelect={run(onUpload)}><FileUp aria-hidden="true" size={15} /> Add a PDF to {doc.chapter}</Command.Item>
              <Command.Item onSelect={run(onStudio)}><Sparkles aria-hidden="true" size={15} /> Open Studio (guide, flashcards, quiz, mind map)</Command.Item>
            </Command.Group>
          )}
          {doc && (
            <Command.Group heading={`Agent jobs for ${doc.chapter}`}>
              {T.agentQuick({ chapter: doc.chapter }).map((t) => (
                <Command.Item key={t} onSelect={run(() => onAgent(t))}><Bot aria-hidden="true" size={15} /> {t}</Command.Item>
              ))}
            </Command.Group>
          )}
          {doc && (
            <Command.Group heading="Ask your teacher">
              <Command.Item onSelect={run(() => onAsk('Quiz me on what I learned last time'))}><Timer aria-hidden="true" size={15} /> Quick recall quiz</Command.Item>
              <Command.Item onSelect={run(() => onAsk('Show me an interactive visual that explains the current concept'))}><Sparkles aria-hidden="true" size={15} /> Show me a visual</Command.Item>
            </Command.Group>
          )}
          {onTheme && (
            <Command.Group heading={T.themes.heading}>
              <Command.Item value="theme meadow paper light" onSelect={run(() => onTheme('meadow'))}><Sun aria-hidden="true" size={15} /> {T.themes.meadow}</Command.Item>
              <Command.Item value="theme midnight botanical dark" onSelect={run(() => onTheme('dark'))}><Moon aria-hidden="true" size={15} /> {T.themes.dark}</Command.Item>
              <Command.Item value="theme playful bright" onSelect={run(() => onTheme('playful'))}><Sparkles aria-hidden="true" size={15} /> {T.themes.playful}</Command.Item>
            </Command.Group>
          )}
        </Command.List>
      </Command>
    </div>
  )
}
