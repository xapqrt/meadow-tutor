/** Manim Community animations: the teacher sends a tiny spec, the Mac renders it once, then it's cached forever. */
import { useEffect, useRef, useState } from 'react'
import { Clapperboard, Loader2, RotateCcw } from 'lucide-react'

export function ManimVideo({ spec }: { spec: Record<string, unknown> }) {
  const [url, setUrl] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [n, setN] = useState(0)
  const body = JSON.stringify(spec)
  const [rate, setRate] = useState(() => { try { return Number(localStorage.getItem('manimRate')) || 0.6 } catch { return 0.6 } })
  const vid = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (vid.current) vid.current.playbackRate = rate; try { localStorage.setItem('manimRate', String(rate)) } catch { /* private */ } }, [rate, url])
  // autoplay when it scrolls into view, pause when it leaves (saves battery, and you never miss the start)
  useEffect(() => {
    const v = vid.current
    if (!v) return
    const io = new IntersectionObserver(([e]) => {
      if (e.intersectionRatio >= 0.6) { if (!v.dataset.done) v.play().catch(() => {}) } else v.pause()
    }, { threshold: [0, 0.6] })
    io.observe(v)
    const onPause = () => { if (v.ended) v.dataset.done = '1' }
    v.addEventListener('ended', onPause)
    return () => { io.disconnect(); v.removeEventListener('ended', onPause) }
  }, [url])
  useEffect(() => {
    let dead = false
    setUrl(null); setErr(null)
    fetch('/api/animate', { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.detail ?? r.statusText); return j })
      .then((j) => { if (!dead) setUrl(j.url) })
      .catch((e) => { if (!dead) setErr(String(e.message ?? e)) })
    return () => { dead = true }
  }, [body, n])
  return (
    <figure className="manim">
      {url ? <video ref={vid} src={url} controls muted playsInline preload="metadata" onLoadedMetadata={(e) => { e.currentTarget.playbackRate = rate }} />
        : err ? <div className="mstate bad">Couldn't render this animation. <button className="link" onClick={() => setN((x) => x + 1)}><RotateCcw aria-hidden="true" size={12} /> Retry</button></div>
        : <div className="mstate"><Loader2 aria-hidden="true" size={15} className="spin" /> Animating{typeof spec.title === 'string' ? ` “${spec.title}”` : ''}…</div>}
      <figcaption><Clapperboard aria-hidden="true" size={12} /> Manim animation{typeof spec.title === 'string' ? ` · ${spec.title}` : ''}
        <span className="speeds">{[0.5, 0.75, 1].map((r) => <button key={r} className={r === rate ? 'on' : ''} onClick={() => setRate(r)}>{r}×</button>)}</span></figcaption>
    </figure>
  )
}
