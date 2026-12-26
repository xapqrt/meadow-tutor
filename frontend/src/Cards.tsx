/**
 * More question cards, all driven by meta.expect.kind (the teacher fills the data; the answer key is in the meta):
 * multi (JEE Advanced multi-correct, real marking) · integer (JEE Main numerical keypad) · matrix (matrix match) ·
 * ar (assertion-reason) · order (put the steps in order) · first (pick the first move) · tf (true/false blitz) ·
 * speed (60-second speed round). Same shell as the MCQ card: timer, ghost, combo, bets, instant verdict.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Delete, Flame, Lightbulb, Lock, RotateCcw, Timer, X, Zap } from 'lucide-react'
import { api } from './api'
import { Md } from './Md'
import { T } from './copy'

export const KINDS = ['multi', 'integer', 'matrix', 'ar', 'order', 'first', 'tf', 'speed'] as const
export type Kind = (typeof KINDS)[number]
export type CardExpect = {
  kind?: string; question?: string; answer?: string | Record<string, string | string[]>
  options?: string[]; assertion?: string; reason?: string; steps?: string[]
  rows?: { k: string; text: string }[]; cols?: { k: string; text: string }[]
  items?: { s?: string; t?: boolean; q?: string; a?: string }[]; seconds?: number
}
type Opt = { k: string; text: string }
type Result = { ok: boolean | null; score?: number; msg: string; label: string }

const LABEL: Record<Kind, string> = {
  multi: 'Multi-correct · +4 all, +1 each, −2 any wrong', integer: 'Numerical answer', matrix: 'Matrix match', ar: 'Assertion & Reason',
  order: 'Put the steps in order', first: 'Pick your first move', tf: 'True / False blitz', speed: 'Speed round',
}
const BETTABLE: Kind[] = ['multi', 'integer', 'ar', 'first']
const EXPLAIN: Kind[] = ['multi', 'integer', 'matrix', 'ar', 'order', 'first']  // these get the optional "explain your thinking" box
export const AR_OPTIONS = [
  'Both A and R are true, and R is the correct explanation of A',
  'Both A and R are true, but R is NOT the correct explanation of A',
  'A is true, but R is false',
  'A is false, but R is true',
]
const done = new Map<string, Result>()  // answered cards stay locked with their verdict
export const cardDone = (id: string) => done.has(id)
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const num = (s: string) => { const v = Number(String(s).replace(/[−–]/g, '-').replace(/[^\d.eE+-]/g, '')); return String(s).trim() && Number.isFinite(v) ? v : null }
export const same = (a: string, b: string) => {
  const x = num(a), y = num(b)
  if (x != null && y != null) return Math.abs(x - y) <= Math.max(0.011, Math.abs(y) * 1e-6)  // JEE numericals: 2 decimals
  return a.replace(/[\s$]/g, '').toLowerCase() === b.replace(/[\s$]/g, '').toLowerCase()
}
export const seeded = <X,>(xs: X[], seed: string) => {  // a stable shuffle that is never the original order
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  const out = xs.map((x, i) => ({ x, r: Math.sin(h + i * 99.7) })).sort((a, b) => a.r - b.r).map((o) => o.x)
  return xs.length > 1 && out.every((x, i) => x === xs[i]) ? [...out.slice(1), out[0]] : out
}
const bestKey = (k: string, doc: number, c: string) => `best:${k}:${doc}:${c || 'any'}`
const read = (k: string) => { try { const v = localStorage.getItem(k); return v == null ? null : +v } catch { return null } }
const write = (k: string, v: number) => { try { localStorage.setItem(k, String(v)) } catch { /* private mode */ } }
const combo = {
  get: () => { try { return +(sessionStorage.getItem('combo') ?? 0) } catch { return 0 } },
  set: (n: number) => { try { sessionStorage.setItem('combo', String(n)) } catch { /* ok */ } },
}

export function StructuredCard({ id, docId, concept, expect, options, onAnswer, onHint }: {
  id: string; docId: number; concept: string; expect: CardExpect; options: Opt[]
  onAnswer: (text: string, confidence: string | null) => void; onHint: () => void
}) {
  const kind = expect.kind as Kind
  const [res, setRes] = useState<Result | null>(done.get(id) ?? null)
  const [conf, setConf] = useState<string | null>(null)
  const [why, setWhy] = useState('')
  const [sec, setSec] = useState(0)
  const [streak, setStreak] = useState(combo.get())
  const t0 = useRef(Date.now())
  const timed = kind === 'tf' || kind === 'speed'
  const limit = timed ? expect.seconds ?? (kind === 'tf' ? 30 : 60) : 0
  const gk = bestKey(kind, docId, concept)
  const [best] = useState(() => read(gk))
  useEffect(() => {
    if (res) return
    const t = setInterval(() => { if (!document.hidden) setSec((Date.now() - t0.current) / 1000) }, 250)
    return () => clearInterval(t)
  }, [res])

  const finish = (r: Result) => {
    if (res) return
    const took = (Date.now() - t0.current) / 1000
    done.set(id, r); setRes(r); setSec(took)
    if (r.ok) { const n = streak + 1; combo.set(n); setStreak(n) } else if (r.ok === false) { combo.set(0); setStreak(0) }
    if (timed && r.score != null) {
      if (best == null || r.score > best) write(gk, r.score)
      if (r.score > 0) api.points(docId, kind, r.score, `${LABEL[kind]}: ${r.score}`).catch(() => {})
    } else if (r.ok && (best == null || took < best)) write(gk, Math.round(took))
    const msg = r.msg + (why.trim() && EXPLAIN.includes(kind) ? `\nMy reasoning: ${why.trim()}` : '')
    setTimeout(() => onAnswer(msg, BETTABLE.includes(kind) ? conf : null), r.ok == null ? 0 : 650)
  }
  const bet = conf ? T.bets[conf] : null
  const pts = res && !timed && bet && res.ok != null ? (res.ok ? `+${bet[0]}` : `${bet[1]}`) : null

  let body: React.ReactNode = null
  if (kind === 'multi') body = <Multi opts={options} answer={String(expect.answer ?? '')} res={res} onDone={finish} />
  else if (kind === 'integer') body = <Keypad docId={docId} answer={String(expect.answer ?? '')} res={res} onDone={finish} />
  else if (kind === 'matrix') body = <Matrix e={expect} res={res} onDone={finish} />
  else if (kind === 'ar') body = <AR e={expect} res={res} onDone={finish} />
  else if (kind === 'order') body = <Order id={id} steps={expect.steps ?? []} res={res} onDone={finish} />
  else if (kind === 'first') body = <First opts={options.length ? options : (expect.options ?? []).map((t, i) => ({ k: 'ABCDEF'[i], text: t }))} answer={String(expect.answer ?? '')} res={res} onDone={finish} />
  else if (kind === 'tf') body = <Blitz items={expect.items ?? []} left={limit - sec} res={res} onDone={finish} />
  else if (kind === 'speed') body = <Speed items={expect.items ?? []} left={limit - sec} res={res} onDone={finish} />

  return (
    <motion.div className={`qcard ${res ? (res.ok ? 'right' : res.ok === false ? 'wrong' : '') : ''}`} initial={{ opacity: 0, y: 8 }}
      animate={res?.ok === false && !timed ? { x: [0, -8, 8, -5, 5, 0], opacity: 1, y: 0 } : { opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
      <div className="qhead">
        <b>{LABEL[kind]}</b>
        {streak > 1 && <span className="qcombo"><Flame aria-hidden="true" size={13} /> {streak} in a row</span>}
        <span className={`qtime ${timed && limit - sec < 6 && !res ? 'low' : ''}`}>
          <Timer aria-hidden="true" size={13} /> {timed ? fmt(Math.max(0, limit - sec)) : fmt(sec)}
          {best != null && <em> · {timed ? `best ${best}` : `ghost ${fmt(best)}`}</em>}
        </span>
      </div>
      {timed && !res && <span className="qrace"><i className="me" style={{ width: `${Math.min(100, (sec / limit) * 100)}%` }} /></span>}
      {!timed && best != null && !res && <span className="qrace"><i className="me" style={{ width: `${Math.min(100, (sec / Math.max(best, 1)) * 100)}%` }} /></span>}
      {body}
      {!res && EXPLAIN.includes(kind) && <textarea className="qwhy" rows={2} value={why} placeholder="Explain your thinking (optional)" onChange={(e) => setWhy(e.target.value)} />}
      {!res && BETTABLE.includes(kind) && (
        <div className="qfoot">
          <div className="qbets">
            <span>{T.betLabel}</span>
            {Object.entries(T.bets).map(([k, [w, l]]) => (
              <button key={k} className={conf === k ? 'on' : ''} onClick={() => setConf(conf === k ? null : k)}>{T.sure[k]} <small>+{w}/{l}</small></button>
            ))}
          </div>
          <button className="btn" onClick={onHint}><Lightbulb aria-hidden="true" size={14} /> Hint</button>
        </div>
      )}
      <AnimatePresence>
        {res && (
          <motion.div className="qverdict" initial={{ opacity: 0, y: 6, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
            <b className={res.ok ? 'ok' : res.ok === false ? 'bad' : ''}>{res.label}</b>
            {pts && <span className={`qpts ${res.ok ? 'right' : 'wrong'}`}>{pts}</span>}
            {timed && res.score != null && <span className="qpts right">+{res.score}</span>}
            {timed && best != null && res.score != null && res.score > best && <span className="qbeat">New best (was {best})</span>}
            {!timed && res.ok && best != null && sec < best && <span className="qbeat">Beat your ghost by {Math.round(best - sec)}s</span>}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function Tiles({ opts, picked, onPick, reveal, disabled }: { opts: Opt[]; picked: Set<string>; onPick: (k: string) => void; reveal?: { key: Set<string> }; disabled: boolean }) {
  return (
    <div className="qopts2">
      {opts.map((o) => {
        const st = reveal ? (reveal.key.has(o.k) ? 'key' : picked.has(o.k) ? 'miss' : '') : picked.has(o.k) ? 'on' : ''
        return <button key={o.k} className={`qopt2 ${st}`} disabled={disabled} onClick={() => onPick(o.k)}><span className="k">{o.k}</span><Md inline>{o.text}</Md></button>
      })}
    </div>
  )
}
const LockBtn = ({ ready, onClick, label = 'Submit' }: { ready: boolean; onClick: () => void; label?: string }) =>
  <div className="qlock"><button className="btn primary" disabled={!ready} onClick={onClick}><Lock aria-hidden="true" size={14} /> {label}</button></div>
const letters = (s: string) => new Set((s.toUpperCase().match(/[A-F]/g) ?? []))

/* 1. multi-correct, JEE Advanced marking: +4 all right, +1 per right pick if no wrong pick, -2 if any wrong, 0 if none */
function Multi({ opts, answer, res, onDone }: { opts: Opt[]; answer: string; res: Result | null; onDone: (r: Result) => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const key = letters(answer)
  const lock = () => {
    const wrong = [...picked].some((k) => !key.has(k)), right = [...picked].filter((k) => key.has(k)).length
    const marks = wrong ? -2 : right === key.size ? 4 : right
    const all = !wrong && right === key.size
    onDone({ ok: all, score: undefined, label: `${all ? 'All correct' : wrong ? 'A wrong option' : 'Partly right'} · ${marks > 0 ? '+' : ''}${marks} under Advanced marking (answer ${[...key].sort().join(', ')})`,
      msg: `Multi-correct: I picked ${[...picked].sort().join(', ') || 'nothing'} (that scores ${marks} with partial marking).` })
  }
  return <>
    <Tiles opts={opts} picked={picked} disabled={!!res} reveal={res ? { key } : undefined}
      onPick={(k) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })} />
    {!res && <p className="muted small">Tick every correct option. A wrong tick costs −2, so only tick what you are sure of.</p>}
    {!res && <LockBtn ready={picked.size > 0} onClick={lock} />}
  </>
}

/* 2. JEE Main numerical: an on-screen keypad, one answer slot, no options to lean on */
function Keypad({ docId, answer, res, onDone }: { docId: number; answer: string; res: Result | null; onDone: (r: Result) => void }) {
  const [v, setV] = useState('')
  const press = (k: string) => setV((s) => (k === '⌫' ? s.slice(0, -1) : k === '−' ? (s.startsWith('-') ? s.slice(1) : '-' + s) : k === '.' && s.includes('.') ? s : (s + k).slice(0, 12)))
  useEffect(() => {
    if (res) return
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,[contenteditable="true"],math-field')) return
      if (/^[0-9.]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === '-') press('−'); else if (e.key === 'Enter' && v) lock()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })
  const lock = async () => {
    let ok: boolean | null = num(answer) != null ? same(v, answer) : null
    if (ok == null) { const r = await api.check(docId, v).catch(() => null); ok = r?.verdict === 'right' ? true : r?.verdict === 'wrong' ? false : null }
    onDone({ ok, label: ok ? 'Correct!' : ok === false ? `Not this one: it's ${answer}` : 'Locked in. Your teacher is checking it.', msg: `My answer: ${v}` })
  }
  return <>
    <div className={`kdisplay ${res ? (res.ok ? 'ok' : 'bad') : ''}`}>{v || <span className="muted">0</span>}</div>
    {!res && <div className="keypad">{['7', '8', '9', '4', '5', '6', '1', '2', '3', '−', '0', '.'].map((k) => <button key={k} onClick={() => press(k)}>{k}</button>)}
      <button className="wide" onClick={() => press('⌫')} aria-label="Delete"><Delete aria-hidden="true" size={16} /></button>
      <button className="wide go" disabled={!v || v === '-'} onClick={lock}><Lock aria-hidden="true" size={14} /> Submit</button></div>}
  </>
}

/* 3. matrix match: tick which Column II entries go with each Column I entry */
function Matrix({ e, res, onDone }: { e: CardExpect; res: Result | null; onDone: (r: Result) => void }) {
  const rows = e.rows ?? [], cols = e.cols ?? []
  const key = (e.answer && typeof e.answer === 'object' ? e.answer : {}) as Record<string, string | string[]>
  const want = (r: string) => new Set((Array.isArray(key[r]) ? key[r] : String(key[r] ?? '').split(/[\s,]+/)).filter(Boolean).map(String))
  const [g, setG] = useState<Record<string, Set<string>>>({})
  const toggle = (r: string, c: string) => setG((x) => { const s = new Set(x[r] ?? []); if (s.has(c)) s.delete(c); else s.add(c); return { ...x, [r]: s } })
  const lock = () => {
    const good = rows.filter((r) => { const a = g[r.k] ?? new Set(), w = want(r.k); return a.size === w.size && [...a].every((x) => w.has(x)) }).length
    onDone({ ok: good === rows.length, label: `${good}/${rows.length} rows right`, msg: `Matrix match: ${rows.map((r) => `${r.k}→${[...(g[r.k] ?? [])].sort().join(',') || '-'}`).join('; ')}` })
  }
  return <>
    <div className="mxwrap"><table className="mx">
      <thead><tr><th /> {cols.map((c) => <th key={c.k} title={c.text}>{c.k}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.k}><th><b>{r.k}</b> <Md inline>{r.text}</Md></th>{cols.map((c) => {
        const on = g[r.k]?.has(c.k), w = want(r.k).has(c.k)
        const st = res ? (w && on ? 'key' : w ? 'missed' : on ? 'miss' : '') : on ? 'on' : ''
        return <td key={c.k}><button className={`mxc ${st}`} disabled={!!res} onClick={() => toggle(r.k, c.k)} aria-label={`${r.k} ${c.k}`}>{(on || (res && w)) && <Check aria-hidden="true" size={14} />}</button></td>
      })}</tr>)}</tbody></table></div>
    <div className="mxcols">{cols.map((c) => <span key={c.k}><b>{c.k}</b> <Md inline>{c.text}</Md></span>)}</div>
    {!res && <LockBtn ready={Object.values(g).some((s) => s.size)} onClick={lock} />}
  </>
}

/* 4. assertion-reason with the standard four options */
function AR({ e, res, onDone }: { e: CardExpect; res: Result | null; onDone: (r: Result) => void }) {
  const [p, setP] = useState<string | null>(null)
  const key = String(e.answer ?? '').toUpperCase().replace(/[^A-D]/g, '').slice(0, 1)
  const opts = AR_OPTIONS.map((t, i) => ({ k: 'ABCD'[i], text: t }))
  return <>
    <div className="arbox"><p><b>Assertion (A):</b> <Md inline>{e.assertion ?? ''}</Md></p><p><b>Reason (R):</b> <Md inline>{e.reason ?? ''}</Md></p></div>
    <Tiles opts={opts} picked={new Set(p ? [p] : [])} disabled={!!res} reveal={res ? { key: new Set([key]) } : undefined} onPick={setP} />
    {!res && <LockBtn ready={!!p} onClick={() => onDone({ ok: p === key, label: p === key ? 'Correct!' : `Not this one: it's ${key}`, msg: `Assertion-Reason: (${p}) ${AR_OPTIONS['ABCD'.indexOf(p!)]}` })} />}
  </>
}

/* 6. put the steps in order: tap them in the order they happen */
function Order({ id, steps, res, onDone }: { id: string; steps: string[]; res: Result | null; onDone: (r: Result) => void }) {
  const shuffled = useMemo(() => seeded(steps.map((s, i) => ({ s, i })), id), [steps, id])
  const [seq, setSeq] = useState<number[]>([])
  const lock = () => {
    const first = seq.findIndex((v, k) => v !== k)
    onDone({ ok: first < 0, label: first < 0 ? 'Perfect order!' : `Step ${first + 1} is out of place`, msg: `My order of the steps:\n${seq.map((i, k) => `${k + 1}. ${steps[i]}`).join('\n')}` })
  }
  return <>
    <ol className="oseq">{seq.map((i, k) => <li key={i} className={res ? (i === k ? 'ok' : 'bad') : ''}><Md inline>{steps[i]}</Md></li>)}
      {!res && seq.length < steps.length && <li className="ghostli">{seq.length ? 'tap the next step' : 'tap the step that comes first'}</li>}</ol>
    {!res && <div className="opool">{shuffled.filter((x) => !seq.includes(x.i)).map((x) => <button key={x.i} className="qopt2" onClick={() => setSeq((q) => [...q, x.i])}><Md inline>{x.s}</Md></button>)}</div>}
    {!res && <div className="qlock">{seq.length > 0 && <button className="btn" onClick={() => setSeq((q) => q.slice(0, -1))}><RotateCcw aria-hidden="true" size={14} /> Undo</button>}
      <button className="btn primary" disabled={seq.length !== steps.length} onClick={lock}><Lock aria-hidden="true" size={14} /> Submit</button></div>}
    {res && !res.ok && <ol className="oseq right">{steps.map((s, k) => <li key={k}><Md inline>{s}</Md></li>)}</ol>}
  </>
}

/* 7. pick the first move: strategy, not arithmetic */
function First({ opts, answer, res, onDone }: { opts: Opt[]; answer: string; res: Result | null; onDone: (r: Result) => void }) {
  const [p, setP] = useState<string | null>(null)
  const key = letters(answer)
  return <>
    <Tiles opts={opts} picked={new Set(p ? [p] : [])} disabled={!!res} reveal={res ? { key } : undefined} onPick={setP} />
    {!res && <LockBtn ready={!!p} onClick={() => onDone({ ok: key.has(p!), label: key.has(p!) ? 'Good instinct!' : `A better first move is ${[...key].join('')}`, msg: `My first move: (${p}) ${opts.find((o) => o.k === p)?.text ?? ''}` })} />}
  </>
}

/* 11. true/false blitz against the clock */
function Blitz({ items, left, res, onDone }: { items: { s?: string; t?: boolean }[]; left: number; res: Result | null; onDone: (r: Result) => void }) {
  const [i, setI] = useState(0)
  const [got, setGot] = useState<boolean[]>([])
  const end = (g: boolean[]) => {
    const right = g.filter((v, k) => v === !!items[k]?.t).length
    const missed = items.filter((it, k) => g[k] !== !!it.t).map((it) => `"${it.s}" (${it.t ? 'true' : 'false'})`)
    onDone({ ok: right === items.length, score: right, label: `${right}/${items.length} right`, msg: `True/False blitz: ${right}/${items.length} right.${missed.length ? ` I got these wrong or missed them: ${missed.join('; ')}` : ''}` })
  }
  useEffect(() => { if (!res && left <= 0) end(got) })  // time up
  const ans = (v: boolean) => { const g = [...got, v]; setGot(g); if (g.length >= items.length) end(g); else setI(i + 1) }
  if (res) return <ul className="tfres">{items.map((it, k) => <li key={k} className={got[k] === !!it.t ? 'ok' : 'bad'}>{got[k] === !!it.t ? <Check aria-hidden="true" size={13} /> : <X aria-hidden="true" size={13} />}<Md inline>{it.s ?? ''}</Md><em>{it.t ? 'True' : 'False'}</em></li>)}</ul>
  const it = items[i]
  return <AnimatePresence mode="wait"><motion.div key={i} className="tfq" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.15 }}>
    <small>{i + 1} / {items.length}</small><div className="tfs"><Md>{it?.s ?? ''}</Md></div>
    <div className="tfb"><button className="tfbtn t" onClick={() => ans(true)}>True</button><button className="tfbtn f" onClick={() => ans(false)}>False</button></div>
  </motion.div></AnimatePresence>
}

/* 13. speed round: as many quick ones as you can before the clock runs out */
function Speed({ items, left, res, onDone }: { items: { q?: string; a?: string }[]; left: number; res: Result | null; onDone: (r: Result) => void }) {
  const [i, setI] = useState(0)
  const [log, setLog] = useState<{ k: number; v: string; ok: boolean }[]>([])
  const [v, setV] = useState('')
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null)
  const end = (l: typeof log) => {
    const right = l.filter((x) => x.ok).length
    const wrong = l.filter((x) => !x.ok).map((x) => `${items[x.k].q} (I wrote ${x.v || 'nothing'}, answer ${items[x.k].a})`)
    onDone({ ok: null, score: right, label: `${right} right${wrong.length ? `, ${wrong.length} wrong` : ''} in ${l.length} tries`, msg: `Speed round: ${right} right out of ${l.length}.${wrong.length ? ` Wrong: ${wrong.join('; ')}` : ''}` })
  }
  useEffect(() => { if (!res && left <= 0) end(log) })
  const submit = (skip = false) => {
    const ok = !skip && same(v, items[i].a ?? '')
    const l = [...log, { k: i, v: skip ? '' : v, ok }]
    setLog(l); setV(''); setFlash(ok ? 'ok' : 'bad'); setTimeout(() => setFlash(null), 250)
    if (i + 1 >= items.length) end(l); else setI(i + 1)
  }
  if (res) return <ul className="tfres">{log.map((x) => <li key={x.k} className={x.ok ? 'ok' : 'bad'}>{x.ok ? <Check aria-hidden="true" size={13} /> : <X aria-hidden="true" size={13} />}<Md inline>{items[x.k].q ?? ''}</Md><em>{items[x.k].a}</em></li>)}</ul>
  return <div className={`spd ${flash ?? ''}`}>
    <small><Zap aria-hidden="true" size={12} /> {i + 1} / {items.length} · {log.filter((x) => x.ok).length} right</small>
    <div className="tfs"><Md>{items[i]?.q ?? ''}</Md></div>
    <div className="qin"><input autoFocus value={v} placeholder="Answer, then Enter" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) submit() }} />
      <button className="btn" onClick={() => submit(true)}>Skip</button></div>
  </div>
}
