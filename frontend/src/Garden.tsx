import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Droplet, Sparkles, X } from 'lucide-react'
import type { Insights, Plant } from './api'
import { subjectColor } from './copy'

const WILT = 0.7  // FSRS recall chance below this = starting to forget

/** One idea as a plant: seed (not taught), sprout (taught), flower (you used it yourself). Fading memory droops it. */
function PlantSvg({ p, color }: { p: Plant; color: string }) {
  const wilt = p.health != null && p.health < WILT
  const h = p.status === 'todo' ? 0 : 14 + Math.round((p.health ?? 0.9) * 16)
  const leaf = wilt ? 'var(--plant-dry)' : 'var(--plant-leaf)'
  return (
    <svg viewBox="0 0 30 44" width="30" height="44" aria-hidden>
      <ellipse cx="15" cy="41" rx="11" ry="2.5" fill="var(--plant-soil)" />
      {p.status === 'todo' ? <ellipse cx="15" cy="39" rx="2.6" ry="1.8" fill="var(--plant-seed)" /> : (
        <g transform={wilt ? 'rotate(14 15 40)' : undefined}>
          <path d={`M15 40 C 15 ${40 - h / 2} 15 ${40 - h / 1.4} 15 ${40 - h}`} stroke={leaf} strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d={`M15 ${40 - h * 0.45} q -7 -3 -8 -8 q 6 1 8 8`} fill={leaf} />
          <path d={`M15 ${40 - h * 0.6} q 7 -3 8 -8 q -6 1 -8 8`} fill={leaf} />
          {p.status === 'checked' && (
            <g transform={`translate(15 ${40 - h})`}>
              {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-3.4" rx="2.6" ry="3.6" fill={wilt ? 'var(--plant-dry)' : color} transform={`rotate(${a})`} opacity={wilt ? 0.6 : 0.92} />)}
              <circle r="2" fill="var(--plant-heart)" />
            </g>
          )}
        </g>
      )}
    </svg>
  )
}

export function Garden({ data, onReview, onLearn }: { data: Insights['garden']; onReview: () => void; onLearn: (docId: number, idea: string) => void }) {
  const [picked, setPicked] = useState<{ docId: number; chapter: string; plant: Plant } | null>(null)
  const all = data.flatMap((g) => g.plants)
  if (!all.length) return null
  const bloom = all.filter((p) => p.status === 'checked').length
  const wilting = all.filter((p) => p.health != null && p.health < WILT).length
  const seeds = all.filter((p) => p.status === 'todo').length
  return (
    <section className="garden">
      <div className="ghead">
        <h2>Your garden</h2>
        <span className="muted small">{bloom} in bloom · {all.length - bloom - seeds} growing · {seeds} {seeds === 1 ? 'seed' : 'seeds'}{wilting ? ` · ${wilting} wilting` : ''}</span>
        {wilting > 0 && <button className="btn" onClick={onReview}><Droplet aria-hidden="true" size={14} /> Water the wilting ones</button>}
      </div>

      <AnimatePresence>
        {picked && (
          <motion.div className="gcard" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
            <div className="gcard-main">
              <div className="gcard-meta">
                <span className="gbadge">{picked.chapter}</span>
                <span className="muted small">{picked.plant.concept}</span>
              </div>
              <strong>{picked.plant.name}</strong>
              {picked.plant.health != null && (
                <div className="ghealth">
                  <span className="gbar"><i className={picked.plant.health < WILT ? 'wilt' : ''} style={{ width: `${Math.round(picked.plant.health * 100)}%` }} /></span>
                  <svg viewBox="0 0 80 22" width="80" height="22" className="gspark" aria-hidden>
                    <line x1="0" y1="8" x2="80" y2="8" stroke="var(--line-strong)" strokeDasharray="2 2" strokeWidth="1" />
                    <path d="M 2 3 Q 28 7 78 20" fill="none" stroke={picked.plant.health < WILT ? '#B85D3B' : 'var(--accent)'} strokeWidth="1.6" />
                    <circle cx={Math.round((1 - picked.plant.health) * 70 + 6)} cy={Math.round((1 - picked.plant.health) * 16 + 3)} r="2.8" fill={picked.plant.health < WILT ? '#B85D3B' : 'var(--accent)'} />
                  </svg>
                  <span className="muted small">{Math.round(picked.plant.health * 100)}% recall{picked.plant.health < WILT ? ' · fading' : ' · strong'}</span>
                </div>
              )}
            </div>
            <div className="gcard-acts">
              {picked.plant.status !== 'todo' && (picked.plant.due || (picked.plant.health != null && picked.plant.health < WILT)) && (
                <button className="btn primary" onClick={() => { setPicked(null); onReview() }}><Droplet aria-hidden="true" size={14} /> Water now</button>
              )}
              <button className="btn" onClick={() => { const { docId, plant } = picked; setPicked(null); onLearn(docId, plant.name) }}>
                <Sparkles aria-hidden="true" size={14} /> {picked.plant.status === 'todo' ? 'Learn this' : 'Practice'} <ArrowRight aria-hidden="true" size={13} />
              </button>
              <button className="icon" aria-label="Close" onClick={() => setPicked(null)}><X aria-hidden="true" size={14} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {data.map((g) => (
        <div key={g.id} className="plot">
          <small>{g.chapter}</small>
          <div className="plants">
            {g.plants.filter((p) => p.status !== 'todo').map((p, i) => {
              const wilt = p.health != null && p.health < WILT
              const active = picked?.plant.id === p.id
              return (
                <motion.button key={p.id} className={`plant ${p.status} ${wilt ? 'wilt' : ''} ${active ? 'active' : ''}`}
                  aria-label={`${p.name} (${p.concept})`}
                  initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 40) * 0.012, duration: 0.25 }}
                  onClick={() => setPicked(active ? null : { docId: g.id, chapter: g.chapter, plant: p })}>
                  <PlantSvg p={p} color={subjectColor(g.subject)} />
                </motion.button>
              )
            })}
            {g.plants.some((p) => p.status !== 'todo') || <span className="muted small nogrow">Nothing planted yet: every idea you learn grows here.</span>}
          </div>
          {g.plants.some((p) => p.status === 'todo') && (
            <div className="seeds" aria-label="Ideas not taught yet">
              {g.plants.filter((p) => p.status === 'todo').map((p) => (
                <button key={p.id} className={`seed ${picked?.plant.id === p.id ? 'active' : ''}`}
                  aria-label={`Learn ${p.name}`} onClick={() => setPicked(picked?.plant.id === p.id ? null : { docId: g.id, chapter: g.chapter, plant: p })} />
              ))}
              {(() => { const todo = g.plants.filter((p) => p.status === 'todo').length; return <span className="muted small">{todo} {todo === 1 ? 'seed' : 'seeds'} to plant</span> })()}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
