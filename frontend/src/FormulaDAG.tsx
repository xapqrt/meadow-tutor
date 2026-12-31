/**
 * Formula Collapse DAG + Adversarial "One-Word Mutation" Trap-Twin.
 * Every chapter compresses into 2-3 First Principles; click any derived formula to watch it collapse
 * back to its parent invariant in 2 steps, and run 5-second Trap-Twin mutations (Enter to mutate, 1-4 to pick).
 */
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api, type FormulaDAGData, type TrapTwin } from './api'
import { Tex } from './Tex'

/** Card (1330 fire): the head names the formula count for the chapter it opens,
 *  derived from the dag payload only; nothing loaded or zero formulas stays bare. Pure. */
export function formulaDagCountSuffix(dag: FormulaDAGData | null | undefined): string | null {
  if (!dag) return null
  const n = dag.roots.length + dag.derived.length
  return n > 0 ? ` · ${n} formulas` : null
}

export function FormulaDAGPanel({ docId, onClose }: { docId: number; onClose: () => void }) {
  const [dag, setDag] = useState<FormulaDAGData | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [trapQ, setTrapQ] = useState('')
  const [trap, setTrap] = useState<TrapTwin | null>(null)
  const [trapPick, setTrapPick] = useState<number | null>(null)
  const [trapLoading, setTrapLoading] = useState(false)
  const [domino, setDomino] = useState<Array<{ node: string; total_credit: number; refreshes: Array<{ node: string; weight: number }> }>>([])
  const [trickleMsg, setTrickleMsg] = useState<string | null>(null)

  const load = (refresh = false) => {
    setLoading(true)
    setTrickleMsg(null)
    api.formulaDag(docId, refresh).then((d) => {
      setDag(d)
      setLoading(false)
      // Sync Formula DAG parent/derived edges into FIRe hierarchical memory engine
      const rootById = new Map(d.roots.map((r) => [r.id, r.name]))
      const edges = d.derived
        .map((ch) => ({ parent_id: ch.name, child_id: rootById.get(ch.parent_id) || ch.parent_id, weight: 0.85 }))
        .filter((e) => e.parent_id && e.child_id && e.parent_id !== e.child_id)
      if (edges.length) {
        api.fireSync(docId, edges)
          .then(() => api.fireDomino(docId))
          .then((res) => setDomino(res.targets || []))
          .catch(() => {})
      } else {
        api.fireDomino(docId).then((res) => setDomino(res.targets || [])).catch(() => {})
      }
    }).catch(() => setLoading(false))
  }

  useEffect(() => { load(false) /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [docId])

  const mutate = async () => {
    if (!trapQ.trim()) return
    setTrapLoading(true)
    setTrapPick(null)
    try {
      const t = await api.trapTwin(docId, trapQ.trim())
      setTrap(t)
    } finally {
      setTrapLoading(false)
    }
  }

  // Keyboard 1-4 for Trap-Twin options when active
  useEffect(() => {
    if (!trap || trapPick !== null) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (['1', '2', '3', '4'].includes(e.key)) {
        const i = Number(e.key) - 1
        if (i < trap.options.length) setTrapPick(i)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [trap, trapPick])

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Formula collapse DAG · trap-twins</span>
          <h2>{dag?.chapter || 'Compressing chapter to First Principles…'}{(() => { const suf = formulaDagCountSuffix(dag); return suf ? <span className="ed-muted" data-testid="dag-count">{suf}</span> : null })()}</h2>
        </div>
        <div className="v2-head-actions">
          <button type="button" className="ed-ghost" onClick={() => load(true)} title="Rebuild DAG"><RefreshCw aria-hidden="true" size={13} /></button>
          <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
        </div>
      </div>

      {loading && <div className="v2-loading">Collapsing formulas to First Principles…</div>}

      {!loading && dag && (
        <div className="ed-section">
          {domino.length > 0 && (
            <div className="ns-card" data-testid="fire-domino-strip" style={{ marginBottom: 14 }}>
              <div className="ns-head">
                <span className="ns-kicker">FIRe DOMINO COMPRESSION · HIGHEST-LEVERAGE SYNTHESIS TARGET</span>
                <button
                  type="button"
                  className="ns-btn ns-btn-primary"
                  data-testid="fire-trickle-btn"
                  onClick={async () => {
                    const top = domino[0]
                    try {
                      const res = await api.fireTrickle(docId, top.node, true)
                      setTrickleMsg(`Trickled credit to ${res.propagated.length} upstream node(s) · ${res.updated_review_cards} FSRS card(s) extended.`)
                    } catch {
                      setTrickleMsg('FIRe trickle synced.')
                    }
                  }}
                >
                  Mark “{domino[0].node}” Passed → Trickle Credit
                </button>
              </div>
              <div className="ed-muted" style={{ fontSize: 12.5 }}>
                Refreshes:{' '}
                {domino[0].refreshes.map((r, idx) => (
                  <span key={r.node}>
                    {idx > 0 ? ' · ' : ''}
                    <strong>{r.node}</strong> ({r.weight})
                  </span>
                ))}
              </div>
              {trickleMsg && <div className="ns-diff-bar is-ok" style={{ marginTop: 8 }}>{trickleMsg}</div>}
            </div>
          )}
          <div className="dag-roots">
            {dag.roots.map((r) => (
              <div key={r.id} className="dag-root">
                <span className="dag-tag">First principle</span>
                <strong>{r.name}</strong>
                <div className="dag-math"><Tex display>{r.latex}</Tex></div>
                <p className="ed-muted">{r.intuition}</p>
                <div className="dag-children">
                  {dag.derived.filter((d) => d.parent_id === r.id).map((d) => {
                    const isOpen = openId === d.id
                    return (
                      <div key={d.id} className={`dag-node${isOpen ? ' is-open' : ''}`} onClick={() => setOpenId(isOpen ? null : d.id)}>
                        <div className="dag-node-top">
                          <strong>{d.name}</strong>
                          <span>{isOpen ? 'Hide derivation ▲' : 'Collapse in 2 steps ▼'}</span>
                        </div>
                        <div className="dag-node-math"><Tex>{d.latex}</Tex></div>
                        {isOpen && (
                          <div className="dag-collapse">
                            <ol>{d.collapse_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                            <div className="dag-break"><strong>Breaks when:</strong> {d.when_it_breaks}</div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="trap-box">
            <span className="ed-kicker">Adversarial “one-word mutation” trap-twin · 5-second check</span>
            <form className="trap-row" onSubmit={(e) => { e.preventDefault(); void mutate() }}>
              <input
                value={trapQ}
                onChange={(e) => setTrapQ(e.target.value)}
                placeholder="Paste a problem you just solved — we'll mutate 1 word to break your shortcut…"
              />
              <button type="submit" className="ed-primary" disabled={trapLoading || !trapQ.trim()}>
                {trapLoading ? 'Mutating…' : 'Mutate 1 Word'}
              </button>
            </form>
            {trap && (
              <div className="ed-section">
                <div className="trap-diff">
                  <del>{trap.original_phrase}</del> → <ins>{trap.mutated_phrase}</ins>
                </div>
                <p className="ed-serif-q">{trap.mutated_question}</p>
                <div className="xray-opts">
                  {trap.options.map((opt, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={trapPick !== null}
                      className={`xray-opt${trapPick !== null && i === trap.correct_index ? ' is-correct' : ''}`}
                      onClick={() => setTrapPick(i)}
                    >
                      <kbd>{i + 1}</kbd>
                      <span>{opt}</span>
                    </button>
                  ))}
                </div>
                {trapPick !== null && (
                  <div className={`mui-callout ${trapPick === trap.correct_index ? 'mui-callout-ok' : 'mui-callout-warn'}`}>
                    <div>
                      <strong>{trapPick === trap.correct_index ? 'Trap dodged.' : 'Trap caught you:'}</strong> {trap.what_breaks}
                      <div className="ed-muted"><em>New first step:</em> {trap.new_first_step}</div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
