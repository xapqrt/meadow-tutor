import { motion } from 'motion/react'
import { Droplet } from 'lucide-react'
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
  const all = data.flatMap((g) => g.plants)
  if (!all.length) return null
  const bloom = all.filter((p) => p.status === 'checked').length
  const wilting = all.filter((p) => p.health != null && p.health < WILT).length
  const seeds = all.filter((p) => p.status === 'todo').length
  return (
    <section className="garden">
      <div className="ghead">
        <h2>Your garden</h2>
        <span className="muted small">{bloom} in bloom · {all.length - bloom - seeds} growing · {seeds} seeds{wilting ? ` · ${wilting} wilting` : ''}</span>
        {wilting > 0 && <button className="btn" onClick={onReview}><Droplet size={14} /> Water the wilting ones</button>}
      </div>
      {data.map((g) => (
        <div key={g.id} className="plot">
          <small>{g.chapter}</small>
          <div className="plants">
            {g.plants.filter((p) => p.status !== 'todo').map((p, i) => {
              const wilt = p.health != null && p.health < WILT
              const tip = `${p.name} · ${p.concept}\n${p.status === 'todo' ? 'Not taught yet: tap to learn it'
                : `${p.status === 'checked' ? 'You have used it yourself' : 'Taught'}${p.health != null ? ` · ${Math.round(p.health * 100)}% likely you still remember it` : ''}${wilt ? ': tap to review' : ''}`}`
              return (
                <motion.button key={p.id} className={`plant ${p.status} ${wilt ? 'wilt' : ''}`} title={tip} aria-label={tip}
                  initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 40) * 0.012, duration: 0.25 }}
                  onClick={() => (p.status === 'todo' ? onLearn(g.id, p.name) : wilt || p.due ? onReview() : onLearn(g.id, p.name))}>
                  <PlantSvg p={p} color={subjectColor(g.subject)} />
                </motion.button>
              )
            })}
            {g.plants.some((p) => p.status !== 'todo') || <span className="muted small nogrow">Nothing planted yet: every idea you learn grows here.</span>}
          </div>
          {g.plants.some((p) => p.status === 'todo') && (
            <div className="seeds" aria-label="Ideas not taught yet">
              {g.plants.filter((p) => p.status === 'todo').map((p) => (
                <button key={p.id} className="seed" title={`${p.name} · ${p.concept}\nNot taught yet: tap to learn it`} aria-label={`Learn ${p.name}`} onClick={() => onLearn(g.id, p.name)} />
              ))}
              <span className="muted small">{g.plants.filter((p) => p.status === 'todo').length} seeds to plant</span>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
