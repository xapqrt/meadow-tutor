// Render audit (rerunnable): open a chapter in the real app, report every KaTeX error and every visible raw-markup
// leak per message and per document. Usage: node render.mjs <base-url> <doc_id> <out-dir>  (point it at a test server)
import { spawn } from 'node:child_process'
const [base, doc, out] = process.argv.slice(2)
const port = 9339
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${out}/chrome-audit-${Date.now()}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const keep = setInterval(() => {}, 1000)
let tabs; for (let i = 0; i < 40; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.length) break } catch {} await sleep(250) }
const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => ws.onopen = r)
let id = 0; const wait = {}; const consoleErrors = []
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id] }
  if (d.method === 'Runtime.exceptionThrown') consoleErrors.push(d.params.exceptionDetails.exception?.description?.slice(0, 160))
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') consoleErrors.push(d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 160)) }
const send = (method, params = {}) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); setTimeout(() => r({}), 30000) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value
const SCAN = (root) => `(() => { const res = []; const leak = /\\\\[a-zA-Z]{2,}|\\$|==|\\]\\(#|(^|\\s)#{1,6}\\s|\\*\\*/;
  document.querySelectorAll(${JSON.stringify(root)}).forEach((b, k) => {
    const where = b.id || ('item' + k)
    b.querySelectorAll('.katex-error').forEach((e) => res.push({ where, type: 'katex', detail: (e.title || '').replace(/^KaTeX parse error: /, '').slice(0, 110), src: e.textContent.slice(0, 90) }))
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n
    while ((n = w.nextNode())) { const p = n.parentElement; if (!p || p.closest('.katex, code, pre, textarea, input, iframe, .actsum, .activity')) continue
      const t = n.textContent; if (leak.test(t)) res.push({ where, type: 'raw', detail: t.trim().slice(0, 110) }) }
  }); return res })()`
await send('Runtime.enable'); await send('Page.enable')
await send('Page.navigate', { url: `${base}/#/c/${doc}` }); await sleep(9000)
const msgs = await ev(`document.querySelectorAll('.tblock').length`)
const chat = await ev(SCAN('.tblock'))
const titles = await ev(`[...document.querySelectorAll('.nbody .entry')].filter(e => e.querySelector('.ic')).map(e => e.textContent.trim())`)
const sheets = []
for (const t of titles ?? []) {
  await ev(`[...document.querySelectorAll('.nbody .entry')].find(e => e.textContent.trim() === ${JSON.stringify(t)})?.click()`); await sleep(2500)
  for (const r of (await ev(SCAN('.sheetbody, .fcard, .quiz, .mindmap'))) ?? []) sheets.push({ ...r, where: t.slice(0, 40) })
  await ev(`document.querySelector('.sheetpane [aria-label="Close"], [aria-label="Close"]')?.click()`); await sleep(600)
}
console.log(JSON.stringify({ messages: msgs, chat, documents: titles, sheets, consoleErrors }, null, 1))
clearInterval(keep); ws.close(); chrome.kill()
