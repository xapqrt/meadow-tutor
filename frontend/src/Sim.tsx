/**
 * Live code visuals written by the teacher, run in a locked sandbox (sandbox-render pattern):
 * opaque-origin iframe (allow-scripts only) + strict CSP, no network, libraries served from /vendor.
 * If the visual throws or renders blank it is sent back to Gemini for repair (generative-UI repair loop).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RotateCcw, Wrench } from 'lucide-react'

const LIBS: Record<string, string> = {
  p5: '<script src="{o}/vendor/p5.min.js"></script>',
  plotly: '<script src="{o}/vendor/plotly.min.js"></script>',
  jsxgraph: '<link rel="stylesheet" href="{o}/vendor/jsxgraph.css"><script src="{o}/vendor/jsxgraphcore.js"></script>',
  katex: '<link rel="stylesheet" href="{o}/vendor/katex.min.css"><script src="{o}/vendor/katex.min.js"></script>',
  three: '<script type="importmap">{"imports":{"three":"{o}/vendor/three.module.min.js"}}</script>',
  '3dmol': '<script src="{o}/vendor/3Dmol-min.js"></script>',
  smiles: '<script src="{o}/vendor/smiles-drawer.min.js"></script>',
}

/** Gemini sometimes sends bare JavaScript (no <script> tag, no libs line): it would show up as text in a white box.
 *  Wrap bare code in a script, and load every library the code clearly uses even if the libs line forgot it. */
export function normalizeSim(code: string): { body: string; libs: string[] } {
  const declared = (code.match(/<!--\s*libs:\s*([^>]*)-->/i)?.[1] ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean).map((w) => w.replace('three.js', 'three'))
  const want = new Set(declared)
  if (/\bPlotly\./.test(code)) want.add('plotly')
  if (/\bJXG\./.test(code)) want.add('jsxgraph')
  if (/from\s+['"]three['"]/.test(code)) want.add('three')
  if (/\$3Dmol\./.test(code)) want.add('3dmol')
  if (/\bSmilesDrawer\b/.test(code)) want.add('smiles')
  if (/\bkatex\.(render|renderToString)\b/.test(code)) want.add('katex')
  const hasOtherVisual = ['plotly', 'jsxgraph', 'three', '3dmol', 'smiles'].some((lib) => want.has(lib))
  if (/\bcreateCanvas\s*\(|\bnew\s+p5\s*\(/.test(code) || (!hasOtherVisual && /\bfunction\s+(setup|draw)\s*\(/.test(code))) want.add('p5')
  const html = /<\s*(script|div|canvas|svg|style|input|button|p|span|h[1-6]|table|label|section|figure)\b/i.test(code)
  const body = html ? code : /^\s*import\s|\bimport\s+[\w*{}\s,]+\s+from\s+['"]/m.test(code) ? `<script type="module">\n${code}\n</script>` : `<script>\n${code}\n</script>`
  return { body, libs: [...want] }
}

function buildDoc(raw: string, id: string): string {
  const o = location.origin
  const cs = typeof document !== 'undefined' ? getComputedStyle(document.querySelector('.app') ?? document.documentElement) : null
  const themeStyle = cs ? `<style>:root{--bg:${cs.getPropertyValue('--bg').trim() || '#F6F4EE'};--panel:${cs.getPropertyValue('--panel').trim() || '#FDFCF9'};--ink:${cs.getPropertyValue('--ink').trim() || '#18241C'};--accent:${cs.getPropertyValue('--accent').trim() || '#2D6A4F'};--line:${cs.getPropertyValue('--line').trim() || 'rgba(24,36,28,.09)'};}body{background:var(--panel);color:var(--ink);}</style>` : ''
  const { body: code, libs: wanted } = normalizeSim(raw)
  const libs = wanted.map((w) => LIBS[w] ?? '').join('\n').replaceAll('{o}', o)
  const csp = `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' ${o}; style-src 'unsafe-inline' ${o}; ` +
    `img-src data: blob: ${o}; font-src data: ${o}; connect-src ${o}/vendor/; form-action 'none'; base-uri 'none'`
  const bridge = `<script>
  (function(){
    var id=${JSON.stringify(id)};
    function post(m){ m.__sim=id; parent.postMessage(m,'*'); }
    window.tutor={ send:function(t){ post({type:'say', text:String(t)}); } };
    // the app pauses this visual while it is scrolled out of view: hold requestAnimationFrame callbacks until it returns
    var paused=false, held=[], raf=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=function(cb){ if(paused){ held.push(cb); return 0; } return raf(cb); };
    window.addEventListener('message', function(e){
      if(!e.data || e.data.__ctl!==id) return;
      paused=!!e.data.pause;
      if(!paused){ var h=held; held=[]; h.forEach(function(cb){ raf(cb); }); }
    });
    window.addEventListener('load', function(){ setTimeout(function(){ try{ if(typeof frameRate==='function') frameRate(30); }catch(_){} }, 50); });
    window.addEventListener('error', function(e){ post({type:'error', text:(e.message||'error')+' at line '+(e.lineno||'?')}); });
    window.addEventListener('unhandledrejection', function(e){ post({type:'error', text:String(e.reason)}); });
    var ro=new ResizeObserver(function(){ post({type:'size', h:Math.ceil(document.body.getBoundingClientRect().height)}); });
    window.addEventListener('load', function(){
      ro.observe(document.body);
      // libraries like p5 2.x run setup() asynchronously: keep looking for content for a few seconds before calling it blank
      var t0=Date.now();
      (function check(){
        var b=document.body, txt=(b.innerText||'').trim(), vis=b.querySelector('canvas,svg,img,.jxgbox,table,input,button');
        var asText=!vis && /function\\s*\\w*\\s*\\(|=>|\\b(let|const|var)\\s+\\w+\\s*=/.test(txt);  // code printed instead of run
        if(asText){ post({type:'error', text:'The code was shown as text instead of running: put JavaScript inside a script tag.'}); return; }
        var has=vis || txt.length>20;
        if(has) post({type:'ok'});
        else if(Date.now()-t0>8000) post({type:'error', text:'The visual rendered blank (no canvas, svg or content).'});
        else setTimeout(check, 400);
      })();
    });
  })();
  </script>`
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<style>html,body{margin:0;padding:0;background:transparent;font:15px/1.5 -apple-system,'Geist Variable',sans-serif;color:#18261d}
body{padding:10px} canvas{max-width:100%;height:auto} input[type=range]{accent-color:#2f7d4f;width:100%}
button{font:inherit;padding:6px 12px;border-radius:10px;border:1px solid rgba(24,38,29,.18);background:#fff;cursor:pointer}</style>
${bridge}${themeStyle}
${libs}</head><body>${code}</body></html>`
}

export function SimFrame({ code, onSay }: { code: string; onSay?: (t: string) => void }) {
  const id = useMemo(() => Math.random().toString(36).slice(2), [])
  const [src, setSrc] = useState(code)
  const [h, setH] = useState(320)
  const [state, setState] = useState<'loading' | 'ok' | 'fixing' | 'failed'>('loading')
  const [err, setErr] = useState('')
  const [nonce, setNonce] = useState(0)
  const tries = useRef(0)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => { setSrc(code); tries.current = 0; setErr(''); setState('loading') }, [code])  // new code for this slot
  useEffect(() => {
    const f = frame.current
    if (!f) return
    const io = new IntersectionObserver(([e]) => f.contentWindow?.postMessage({ __ctl: id, pause: !e.isIntersecting }, '*'))
    io.observe(f)
    return () => io.disconnect()
  }, [id, nonce])

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const m = e.data
      if (!m || m.__sim !== id || e.source !== frame.current?.contentWindow) return
      if (m.type === 'size') setH(Math.min(900, Math.max(160, Number(m.h) + 4)))
      else if (m.type === 'ok') setState((s) => (s === 'fixing' ? s : 'ok'))
      else if (m.type === 'say' && onSay) onSay(String(m.text).slice(0, 500))
      else if (m.type === 'error') setErr(String(m.text))
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [id, onSay])

  // a repaired visual that runs replaces the broken code where it is stored, so the fix happens once, not on every open
  useEffect(() => {
    if (state !== 'ok' || err || src === code) return
    const t = setTimeout(() => {  // still running a few seconds later: a draw loop that throws would have reported by now
      fetch('/api/sim/keep', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old: code, new: src }) }).catch(() => {})
    }, 4000)
    return () => clearTimeout(t)
  }, [state, err, src, code])

  // repair loop: up to two automatic fixes, then show what went wrong
  useEffect(() => {
    if (!err || state === 'fixing') return
    if (tries.current >= 2) { setState('failed'); return }
    tries.current += 1
    setState('fixing')
    fetch('/api/sim/repair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: src, error: err }) })
      .then((r) => r.json())
      .then((r) => { if (r.code) { setSrc(r.code); setErr(''); setState('loading'); setNonce((n) => n + 1) } else setState('failed') })
      .catch(() => setState('failed'))
  }, [err, src, state])

  return (
    <div className={`sim ${state}`}>
      <iframe ref={frame} key={nonce} title="Interactive visual" sandbox="allow-scripts" srcDoc={buildDoc(src, id)} style={{ height: h }} />
      {state === 'loading' && <span className="simstate"><Loader2 aria-hidden="true" size={13} className="spin" /> Building the visual</span>}
      {state === 'fixing' && <span className="simstate"><Wrench aria-hidden="true" size={13} /> Fixing the visual</span>}
      {state === 'failed' && (
        <span className="simstate bad">This visual didn't run ({err.slice(0, 80)}).
          <button className="link" onClick={() => { tries.current = 0; setErr(''); setState('loading'); setNonce((n) => n + 1) }}><RotateCcw aria-hidden="true" size={12} /> Retry</button></span>
      )}
    </div>
  )
}
