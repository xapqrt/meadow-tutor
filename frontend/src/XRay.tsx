/**
 * 45-Second Live Cognitive X-Ray:
 * Rapid-fire intuition probes (keyboard 1-4 / A-D / Enter) -> Mental Model Diff -> 1-click surgical patch.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type XRayDiff, type XRayPack } from './api'

export function XRayModal({
  docId,
  initialPack,
  onLaunchPatch,
  onClose,
}: {
  docId: number
  initialPack?: XRayPack | null
  onLaunchPatch: (patchPrompt: string) => void
  onClose: () => void
}) {
  const [pack, setPack] = useState<XRayPack | null>(initialPack ?? null)
  const [loading, setLoading] = useState(!initialPack)
  const [idx, setIdx] = useState(0)
  const [answers, setAnswers] = useState<{ id: string; choice?: number; value?: number; seconds: number }[]>([])
  const [sliderVal, setSliderVal] = useState(0)
  const [diff, setDiff] = useState<XRayDiff | null>(null)
  const t0 = useRef(0)

  useEffect(() => {
    if (initialPack) return
    let dead = false
    api.xrayStart(docId).then((p) => {
      if (dead) return
      setPack(p)
      if (p.probes[0]?.slider) setSliderVal((p.probes[0].slider.min + p.probes[0].slider.max) / 2)
      setLoading(false)
      t0.current = performance.now()
    }).catch(() => { if (!dead) setLoading(false) })
    return () => { dead = true }
  }, [docId, initialPack])

  const probe = pack?.probes[idx]
  useEffect(() => {
    t0.current = performance.now()
  }, [idx])

  const submitAnswer = useCallback(async (ans: { choice?: number; value?: number }) => {
    if (!pack || !probe) return
    const secs = (performance.now() - t0.current) / 1000
    const next = [...answers, { id: probe.id, ...ans, seconds: secs }]
    setAnswers(next)
    if (idx + 1 < pack.probes.length) {
      const nxt = pack.probes[idx + 1]
      if (nxt?.slider) setSliderVal((nxt.slider.min + nxt.slider.max) / 2)
      setIdx(idx + 1)
    } else {
      setLoading(true)
      const res = await api.xrayEvaluate(pack.run_id, next)
      setDiff(res)
      setLoading(false)
    }
  }, [pack, probe, answers, idx])

  // Keyboard: 1-4 or A-D for MCQ probes, Enter for slider / launch patch
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') {
        if (e.key === 'Enter' && probe?.kind === 'slider') {
          e.preventDefault()
          void submitAnswer({ value: sliderVal })
        }
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || loading) return
      if (diff && e.key === 'Enter') {
        e.preventDefault()
        onLaunchPatch(diff.patch_prompt)
        return
      }
      if (!probe || diff) return
      if (probe.kind === 'slider' && e.key === 'Enter') {
        e.preventDefault()
        void submitAnswer({ value: sliderVal })
      } else if (probe.options?.length) {
        const k = e.key.toLowerCase()
        const map: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 }
        if (k in map && map[k] < probe.options.length) {
          void submitAnswer({ choice: map[k] })
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [probe, diff, loading, sliderVal, submitAnswer, onLaunchPatch])

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">45-second cognitive x-ray</span>
          <h2>{pack?.concept || 'Scanning your mental model…'}</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

      {loading && <div className="v2-loading">Running cognitive probe…</div>}

      {!loading && !diff && probe && (
        <div className="ed-section">
          <div className="xray-meta">
            <span>Probe {idx + 1} / {pack!.probes.length} · <strong>{probe.idea_name}</strong></span>
            <span>Gut intuition (&lt;10s)</span>
          </div>
          <p className="xray-prompt">{probe.prompt}</p>
          {probe.kind === 'slider' && probe.slider ? (
            <div className="ed-section">
              <label className="mui-slider">
                <div className="mui-slider-row">
                  <span>{probe.slider.label}</span>
                  <strong>{sliderVal.toFixed(1)} {probe.slider.unit || ''}</strong>
                </div>
                <input
                  type="range"
                  min={probe.slider.min}
                  max={probe.slider.max}
                  step={(probe.slider.max - probe.slider.min) / 40}
                  value={sliderVal}
                  onChange={(e) => setSliderVal(parseFloat(e.target.value))}
                />
              </label>
              <div>
                <button type="button" className="ed-primary" onClick={() => submitAnswer({ value: sliderVal })}>
                  Lock Estimate <kbd>↵</kbd>
                </button>
              </div>
            </div>
          ) : (
            <div className="xray-opts">
              {(probe.options || []).map((opt, i) => (
                <button key={i} type="button" className="xray-opt" onClick={() => submitAnswer({ choice: i })}>
                  <kbd>{i + 1}</kbd>
                  <span>{opt}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!loading && diff && (
        <div className="ed-section">
          <div className="xray-banner">
            <strong>Saved ~{diff.minutes_saved} min</strong> — skipping {diff.mastered.length} idea{diff.mastered.length === 1 ? '' : 's'} you already intuited.
          </div>
          <div className="xray-cols">
            <div className="xray-col">
              <h4>Already in your brain ({diff.mastered.length})</h4>
              {diff.mastered.length === 0 && <p className="ed-muted">None skipped — fresh territory.</p>}
              {diff.mastered.map((m) => (
                <div key={m.id} className="xray-item">
                  <strong>{m.idea_name}</strong> <span className="ed-mono ed-muted">{m.seconds}s</span>
                </div>
              ))}
            </div>
            <div className="xray-col">
              <h4>Surgical patch targets ({diff.gaps.length})</h4>
              {diff.gaps.length === 0 && <p className="ed-muted">Zero gaps — ready for JEE Advanced trap-twins.</p>}
              {diff.gaps.map((g) => (
                <div key={g.id} className="xray-item">
                  <strong>{g.idea_name}</strong>
                  <small className="ed-muted">{g.why}</small>
                </div>
              ))}
            </div>
          </div>
          <div>
            <button type="button" className="ed-primary" onClick={() => onLaunchPatch(diff.patch_prompt)}>
              Launch {diff.patch_minutes}-Min Surgical Patch on Stage <kbd>↵</kbd>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
