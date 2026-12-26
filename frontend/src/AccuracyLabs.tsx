/**
 * Meadow Tutor — Precision Speed & Accuracy Labs (Editorial Meadow Paper, zero UI slop).
 * 1. SanityDrill: 5-second dimension / limit / symmetry elimination + streak + live SymPy limit verifier
 * 2. GhostDerivation: Faded multi-step derivations (fade levels 1-3) + reveal fallback
 * 3. AutopsyPreflight: true 1-keystroke (1-4) failure-mode logger + weekly marks-lost tax + Pre-Flight Checklist
 * 4. ChemStudio: Organic Reagent-Pathway Stepper (←/→) + Inorganic Exceptions-Only Burst (1-4 / Enter)
 * 5. TriageSprint: 15s/question keyboard triage (1 Kill / 2 Round 2 / 3 Skip) + ref-safe timer + rerun
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type GhostDeriv, type InorganicException, type OrganicPathway, type PreflightData, type SanityDrillItem, type TriageResult, type TriageSprintData } from './api'
import { Tex } from './Tex'

/* ---------------- 1. 3-Second Sanity-Check Reflex ---------------- */
export function SanityDrill({ docId, initialDrills, onClose }: { docId?: number; initialDrills?: SanityDrillItem[]; onClose: () => void }) {
  const [drills, setDrills] = useState<SanityDrillItem[]>(initialDrills ?? [])
  const [loading, setLoading] = useState(!(initialDrills && initialDrills.length > 0))
  const [idx, setIdx] = useState(0)
  const [pick, setPick] = useState<number | null>(null)
  const [streak, setStreak] = useState(0)
  const [expr, setExpr] = useState('sin(x)/x')
  const [point, setPoint] = useState('0')
  const [expected, setExpected] = useState('1')
  const [limRes, setLimRes] = useState<{ passed: boolean; computed: string; expected: string } | null>(null)

  useEffect(() => {
    if (initialDrills && initialDrills.length > 0) {
      setDrills(initialDrills)
      setLoading(false)
      return
    }
    let dead = false
    setLoading(true)
    setIdx(0)
    setPick(null)
    const load = docId ? api.docSanityDrills(docId) : api.sanityDrills()
    load
      .then((items) => {
        if (dead) return
        if (items.length > 0) {
          setDrills(items)
        } else if (docId) {
          return api.sanityDrills().then((fb) => { if (!dead) setDrills(fb) })
        }
      })
      .catch(() => {
        if (!docId || dead) return
        return api.sanityDrills().then((fb) => { if (!dead) setDrills(fb) }).catch(() => {})
      })
      .finally(() => { if (!dead) setLoading(false) })
    return () => { dead = true }
  }, [docId, initialDrills])

  const cur = drills[idx]
  const choose = useCallback((i: number) => {
    if (!cur || pick !== null) return
    setPick(i)
    setStreak((s) => (i === cur.correct_index ? s + 1 : 0))
  }, [cur, pick])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (pick === null && cur && ['1', '2', '3', '4'].includes(e.key)) {
        const i = Number(e.key) - 1
        if (i < cur.options.length) choose(i)
      } else if (pick !== null && e.key === 'Enter') {
        e.preventDefault()
        setPick(null)
        setIdx((n) => (n + 1) % Math.max(1, drills.length))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pick, cur, drills.length, choose])

  const runLimit = async () => {
    try {
      const r = await api.sanityLimit({ expr, variable: 'x', point, expected })
      setLimRes(r)
    } catch { setLimRes(null) }
  }

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Sanity-check reflex{streak > 0 ? ` · ${streak} clean in a row` : ''}</span>
          <h2>Eliminate in 5 seconds — no full derivation</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

      {loading && !cur && (
        <p className="ed-muted" role="status">Building drills from this chapter…</p>
      )}

      {cur && (
        <div className="ed-section">
          <div className="ed-meta">
            <span>{cur.topic} · {idx + 1} / {drills.length}</span>
            <span>Invariant: {cur.invariant}</span>
          </div>
          <p className="ed-serif-q">{cur.prompt}</p>
          <div className="ed-list">
            {cur.options.map((opt, i) => {
              const cls = pick === null ? '' : i === cur.correct_index ? ' is-ok' : i === pick ? ' is-bad' : ' is-dim'
              return (
                <button key={i} type="button" className={`ed-row-btn${cls}`} disabled={pick !== null} onClick={() => choose(i)}>
                  <kbd>{i + 1}</kbd>
                  <div className="ed-row-main">
                    <span className="ed-mono">{opt}</span>
                    {pick !== null && <small>{cur.eliminations[i]}</small>}
                  </div>
                </button>
              )
            })}
          </div>
          {pick !== null && (
            <div className="ed-foot">
              <span className={pick === cur.correct_index ? 'ed-ok' : 'ed-bad'}>
                {pick === cur.correct_index ? 'Clean elimination.' : 'Check the boundary limit — never derive what a 1-second limit kills.'}
              </span>
              <button type="button" className="ed-primary" onClick={() => { setPick(null); setIdx((n) => (n + 1) % drills.length) }}>
                Next <kbd>↵</kbd>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="ed-section ed-rule-top">
        <span className="ed-kicker">Live SymPy limit probe</span>
        <form className="ed-inline-form" onSubmit={(e) => { e.preventDefault(); void runLimit() }}>
          <input value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="expr in x" />
          <span>as x →</span>
          <input className="ed-sm" value={point} onChange={(e) => setPoint(e.target.value)} placeholder="0 or oo" />
          <span>expect</span>
          <input className="ed-sm" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="1" />
          <button type="submit" className="ed-primary">Verify</button>
        </form>
        {limRes && (
          <p className={`ed-note ${limRes.passed ? 'ed-ok' : 'ed-bad'}`}>
            {limRes.passed ? 'Passes limit check' : 'Fails limit check'} — computed: <Tex>{limRes.computed}</Tex> (expected <Tex>{limRes.expected}</Tex>).
          </p>
        )}
      </div>
    </div>
  )
}

/* ---------------- 2. Ghost-Step Faded Derivations ---------------- */
export function GhostDerivation({ docId, initialDeriv, onClose }: { docId: number; initialDeriv?: GhostDeriv; onClose: () => void }) {
  const [fade, setFade] = useState(1)
  const [variant, setVariant] = useState(0)
  const [deriv, setDeriv] = useState<GhostDeriv | null>(initialDeriv ?? null)
  const [loading, setLoading] = useState(!initialDeriv)
  const [inputs, setInputs] = useState<Record<number, string>>({})
  const [verdicts, setVerdicts] = useState<Record<number, { correct: boolean; expected_tex: string; hint: string; revealed?: boolean }>>({})

  useEffect(() => {
    setVariant(0)
  }, [docId])

  useEffect(() => {
    setInputs({})
    setVerdicts({})
    if (fade === 1 && variant === 0 && initialDeriv) {
      setDeriv(initialDeriv)
      setLoading(false)
      return
    }
    let dead = false
    setLoading(true)
    api.ghostStep(docId, fade, variant)
      .then((d) => { if (!dead) setDeriv(d) })
      .catch(() => {})
      .finally(() => { if (!dead) setLoading(false) })
    return () => { dead = true }
  }, [docId, fade, variant, initialDeriv])

  const check = async (stepIdx: number) => {
    if (!deriv || !inputs[stepIdx]?.trim()) return
    const res = await api.ghostStepCheck(docId, deriv.id, stepIdx, inputs[stepIdx].trim())
    setVerdicts((v) => ({ ...v, [stepIdx]: res }))
  }

  const reveal = (stepIdx: number, tex: string) => {
    setVerdicts((v) => ({ ...v, [stepIdx]: { correct: true, expected_tex: tex, hint: '', revealed: true } }))
  }

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Ghost-step faded derivation</span>
          <h2>{deriv?.title || (loading ? 'Building drills from this chapter…' : 'No derivation available')}</h2>
        </div>
        <div className="ed-head-right">
          {(deriv?.variant_count ?? 1) > 1 && (
            <button
              type="button"
              className="ed-link"
              onClick={() => setVariant((v) => (v + 1) % (deriv?.variant_count ?? 1))}
            >
              Next ({variant + 1}/{deriv?.variant_count})
            </button>
          )}
          <div className="ed-seg">
            {[1, 2, 3].map((lvl) => (
              <button key={lvl} type="button" className={fade === lvl ? 'is-on' : ''} onClick={() => setFade(lvl)}>
                Fade {lvl}
              </button>
            ))}
          </div>
          <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
        </div>
      </div>

      {loading && !deriv && (
        <p className="ed-muted" role="status">Building drills from this chapter…</p>
      )}

      {deriv && (
        <ol className="ed-steps">
          {deriv.steps.map((s) => {
            const v = verdicts[s.idx]
            const showMath = !s.blank || v?.correct
            return (
              <li key={s.idx} className={`ed-step${s.blank ? ' is-blank' : ''}`}>
                <div className="ed-step-label">
                  <span>{s.idx + 1}. {s.label}</span>
                  {s.pivot && <span className="ed-muted">{v?.revealed ? 'revealed' : 'load-bearing pivot'}</span>}
                </div>
                {showMath ? (
                  <div className="ed-step-math"><Tex display>{s.tex}</Tex></div>
                ) : (
                  <div className="ed-ghost-input">
                    <input
                      value={inputs[s.idx] ?? ''}
                      onChange={(e) => setInputs((m) => ({ ...m, [s.idx]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') void check(s.idx) }}
                      placeholder={s.hint || 'Supply the missing pivot step (SymPy or expression)…'}
                    />
                    <button type="button" className="ed-primary" onClick={() => check(s.idx)}>Check</button>
                  </div>
                )}
                {v && !v.correct && (
                  <div className="ed-foot">
                    <p className="ed-note ed-bad">Not quite. Hint: {v.hint || 'Check the governing constraint.'}</p>
                    <button type="button" className="ed-link" onClick={() => reveal(s.idx, v.expected_tex || s.tex)}>
                      Reveal step
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/* ---------------- 3. Silly-Error Autopsy & Pre-Flight Checklist ---------------- */
export function AutopsyPreflight({ docId, initialData, onClose }: { docId: number; initialData?: PreflightData; onClose: () => void }) {
  const [data, setData] = useState<PreflightData | null>(initialData ?? null)
  const [note, setNote] = useState('')
  const [concept, setConcept] = useState('')
  const [flash, setFlash] = useState<string | null>(null)

  const reload = useCallback(() => {
    api.preflight(docId).then(setData).catch(() => {})
  }, [docId])

  useEffect(() => {
    if (!initialData) reload()
  }, [initialData, reload])

  const log = useCallback(async (mode: 'concept' | 'misread' | 'algebra' | 'guess') => {
    await api.logAutopsy({ doc_id: docId, concept: concept || 'Current chapter', mode, note, marks_lost: 5 })
    setNote('')
    setFlash(`Logged ${mode} (−5 marks)`)
    window.setTimeout(() => setFlash(null), 1800)
    reload()
  }, [docId, concept, note, reload])

  // True 1-keystroke failure-mode logging when not typing in an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '1') void log('misread')
      else if (e.key === '2') void log('algebra')
      else if (e.key === '3') void log('guess')
      else if (e.key === '4') void log('concept')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [log])

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Error autopsy · 7-day accuracy tax</span>
          <h2>Pre-Flight Checklist ({data?.total_marks_lost ?? 0} marks lost this week)</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

      {data && (
        <div className="ed-two-col">
          <div>
            <span className="ed-kicker">Your top 3 pre-flight rules</span>
            <ol className="ed-checklist">
              {data.checklist.map((c, i) => (
                <li key={i}>
                  <p>{c.rule}</p>
                  {c.marks_lost > 0 && <span className="ed-bad">−{c.marks_lost} marks this week</span>}
                </li>
              ))}
            </ol>
          </div>
          <div>
            <span className="ed-kicker">Log a miss in 1 keystroke (−5 marks under +4/−1)</span>
            <div className="ed-stack">
              <input value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="Concept (optional)" />
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Exact slip (e.g. read diameter as radius)" />
              <div className="ed-tag-grid">
                <button type="button" className="ed-row-btn" onClick={() => log('misread')}><kbd>1</kbd> Misread constraint</button>
                <button type="button" className="ed-row-btn" onClick={() => log('algebra')}><kbd>2</kbd> Algebra / sign slip</button>
                <button type="button" className="ed-row-btn" onClick={() => log('guess')}><kbd>3</kbd> Low-conf guess</button>
                <button type="button" className="ed-row-btn" onClick={() => log('concept')}><kbd>4</kbd> Concept gap</button>
              </div>
              {flash && <span className="ed-ok ed-mono">{flash}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------- 4. Chemistry Precision Studio (Organic + Inorganic Exceptions) ---------------- */
export function ChemStudio({
  initialChem,
  onClose,
}: {
  initialChem?: { organic: OrganicPathway[]; inorganic: InorganicException[] }
  onClose: () => void
}) {
  const [tab, setTab] = useState<'organic' | 'inorganic'>('organic')
  const [pathways, setPathways] = useState<OrganicPathway[]>(initialChem?.organic ?? [])
  const [exceptions, setExceptions] = useState<InorganicException[]>(initialChem?.inorganic ?? [])
  const [pIdx, setPIdx] = useState(0)
  const [eIdx, setEIdx] = useState(0)
  const [ePick, setEPick] = useState<number | null>(null)

  useEffect(() => {
    if (!initialChem?.organic?.length) api.chemOrganic().then(setPathways).catch(() => {})
    if (!initialChem?.inorganic?.length) api.chemInorganic().then(setExceptions).catch(() => {})
  }, [initialChem])

  const path = pathways[pIdx]
  const exc = exceptions[eIdx]

  // Keyboard: ←/→ cycle Organic pathways; 1-4 answer Inorganic exceptions & Enter advances
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (tab === 'organic' && pathways.length > 1) {
        if (e.key === 'ArrowRight') setPIdx((n) => (n + 1) % pathways.length)
        else if (e.key === 'ArrowLeft') setPIdx((n) => (n - 1 + pathways.length) % pathways.length)
      } else if (tab === 'inorganic' && exc) {
        if (ePick === null && ['1', '2', '3', '4'].includes(e.key)) {
          const i = Number(e.key) - 1
          if (i < exc.options.length) setEPick(i)
        } else if (ePick !== null && e.key === 'Enter') {
          e.preventDefault()
          setEPick(null)
          setEIdx((n) => (n + 1) % Math.max(1, exceptions.length))
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab, pathways.length, exc, ePick, exceptions.length])

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">Chemistry precision studio</span>
          <h2>{tab === 'organic' ? 'Organic Mechanism & Regioselectivity Flips' : 'Inorganic Exceptions-Only Diff'}</h2>
        </div>
        <div className="ed-head-right">
          <div className="ed-seg">
            <button type="button" className={tab === 'organic' ? 'is-on' : ''} onClick={() => setTab('organic')}>Organic</button>
            <button type="button" className={tab === 'inorganic' ? 'is-on' : ''} onClick={() => setTab('inorganic')}>Inorganic</button>
          </div>
          <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
        </div>
      </div>

      {tab === 'organic' && path && (
        <div className="ed-section">
          <div className="ed-seg-wrap">
            {pathways.map((p, i) => (
              <button key={p.id} type="button" className={`ed-tab-text${i === pIdx ? ' is-on' : ''}`} onClick={() => setPIdx(i)}>
                {p.title}
              </button>
            ))}
          </div>
          <p className="ed-mono ed-substrate">Substrate: {path.substrate}</p>
          <div className="ed-two-col">
            {path.steps.map((s, i) => (
              <div key={i} className="ed-pathway-col">
                <span className="ed-kicker">Path {i + 1} · {s.reagent}</span>
                <p><strong>Cleavage:</strong> {s.cleavage}</p>
                <p><strong>Intermediate:</strong> {s.intermediate}</p>
                <p className="ed-ok"><strong>Product:</strong> {s.product}</p>
                <p className="ed-bad"><strong>Trap:</strong> {s.trap}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'inorganic' && exc && (
        <div className="ed-section">
          <div className="ed-meta">
            <span>{exc.group}</span>
            <span>Exception {eIdx + 1} / {exceptions.length}</span>
          </div>
          <p className="ed-serif-q">{exc.question}</p>
          <div className="ed-list">
            {exc.options.map((opt, i) => {
              const cls = ePick === null ? '' : i === exc.correct_index ? ' is-ok' : i === ePick ? ' is-bad' : ' is-dim'
              return (
                <button key={i} type="button" className={`ed-row-btn${cls}`} disabled={ePick !== null} onClick={() => setEPick(i)}>
                  <kbd>{i + 1}</kbd><span>{opt}</span>
                </button>
              )
            })}
          </div>
          {ePick !== null && (
            <div className="ed-diff-note">
              <div><del>Naive rule: {exc.naive_rule}</del></div>
              <div className="ed-ok"><strong>Actual order: {exc.actual_order}</strong></div>
              <p>{exc.why}</p>
              <button type="button" className="ed-primary" onClick={() => { setEPick(null); setEIdx((n) => (n + 1) % exceptions.length) }}>
                Next exception <kbd>↵</kbd>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------------- 5. 15-Second Exam Triage ("Skip-Sense" Simulator) ---------------- */
export function TriageSprint({ docId, onClose }: { docId: number; onClose: () => void }) {
  const [sprint, setSprint] = useState<TriageSprintData | null>(null)
  const [idx, setIdx] = useState(0)
  const [left, setLeft] = useState(15.0)
  const [decisions, setDecisions] = useState<{ q_id: number; pick: string; ideal_bucket: string }[]>([])
  const [result, setResult] = useState<TriageResult | null>(null)
  const t0 = useRef(0)
  const decideRef = useRef<(p: 'kill' | 'round2' | 'skip') => void>(() => {})

  const startSprint = useCallback(() => {
    setResult(null)
    setDecisions([])
    setIdx(0)
    api.triageSprint(docId, 8).then((s) => {
      setSprint(s)
      setLeft(s.time_per_item)
      t0.current = performance.now()
    }).catch(() => {})
  }, [docId])

  useEffect(() => { startSprint() }, [startSprint])

  const item = sprint?.items[idx]

  const decide = useCallback(async (pick: 'kill' | 'round2' | 'skip') => {
    if (!sprint || !item || result) return
    const next = [...decisions, { q_id: item.q_id, pick, ideal_bucket: item.ideal_bucket }]
    setDecisions(next)
    if (idx + 1 < sprint.items.length) {
      setIdx(idx + 1)
      setLeft(sprint.time_per_item)
      t0.current = performance.now()
    } else {
      const gr = await api.triageGrade(docId, next)
      setResult(gr)
    }
  }, [sprint, item, result, decisions, idx, docId])

  useEffect(() => { decideRef.current = (p) => { void decide(p) } }, [decide])

  useEffect(() => {
    if (!item || result) return
    const limit = sprint?.time_per_item ?? 15
    const id = window.setInterval(() => {
      const rem = Math.max(0, limit - (performance.now() - t0.current) / 1000)
      setLeft(rem)
      if (rem <= 0) {
        window.clearInterval(id)
        decideRef.current('skip')
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [item, result, sprint?.time_per_item])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!item || result || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '1') decideRef.current('kill')
      else if (e.key === '2') decideRef.current('round2')
      else if (e.key === '3') decideRef.current('skip')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, result])

  return (
    <div className="ed-sheet">
      <div className="ed-head">
        <div>
          <span className="ed-kicker">15-second exam triage · skip-sense</span>
          <h2>Do not solve — bucket by +4/−1 yield</h2>
        </div>
        <button type="button" className="ed-link" onClick={onClose}>Stage <kbd>Esc</kbd></button>
      </div>

      {!result && item && (
        <div className="ed-section">
          <div className="ed-meta">
            <span>{item.label} · {idx + 1} / {sprint!.items.length}</span>
            <span className={left < 4 ? 'ed-bad ed-mono' : 'ed-mono'}>{left.toFixed(1)}s</span>
          </div>
          <div className="ed-progress"><div style={{ width: `${(left / (sprint?.time_per_item || 15)) * 100}%` }} /></div>
          <p className="ed-serif-q">{item.text}</p>
          <div className="ed-triage-keys">
            <button type="button" className="ed-row-btn" onClick={() => decide('kill')}><kbd>1</kbd> Kill Now (&lt;90s)</button>
            <button type="button" className="ed-row-btn" onClick={() => decide('round2')}><kbd>2</kbd> Round 2 (2–4m)</button>
            <button type="button" className="ed-row-btn" onClick={() => decide('skip')}><kbd>3</kbd> Skip (Trap)</button>
          </div>
        </div>
      )}

      {!result && sprint && sprint.items.length === 0 && (
        <p className="ed-muted">{sprint.message || 'No practice questions for this chapter yet; they are being built from your workbook.'}</p>
      )}

      {result && (
        <div className="ed-section">
          <div className="ed-stat-strip">
            <div><span className="ed-kicker">Triage accuracy</span><strong>{Math.round(result.accuracy * 100)}%</strong></div>
            <div><span className="ed-kicker">Projected +4/−1 EV delta</span><strong className={result.ev_gain >= 0 ? 'ed-ok' : 'ed-bad'}>{result.ev_gain >= 0 ? '+' : ''}{result.ev_gain} marks</strong></div>
            <div><span className="ed-kicker">Bucketed</span><strong>{result.correct} / {result.total}</strong></div>
          </div>
          <div className="ed-empty-actions">
            <button type="button" className="ed-primary" onClick={startSprint}>Run another sprint</button>
            <button type="button" className="ed-ghost" onClick={onClose}>Return to Stage</button>
          </div>
        </div>
      )}
    </div>
  )
}
