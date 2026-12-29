#!/usr/bin/env python3
"""Fresh-profile CDP capture of the Meadow Tutor desk.

Fires its own headless chromium with a throwaway profile (stranger test: no
sign-in state), opens the desk, and takes 4 verified frames:

  f1_tour  tour tooltip auto-open (stop 1/7)
  f2_desk  tour dismissed, clean desk
  f3_mock  mock-test card in view
  f4_drill formula-drill card in view

Usage: python3 tools/capture_desk_tour.py [base_url] [outdir]
Exits nonzero unless all 4 frames exist and are pairwise distinct.
"""
import base64, json, os, shutil, subprocess, sys, time, urllib.request
from websockets.sync.client import connect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8929"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/mtcap"
CHROME = shutil.which("chromium") or shutil.which("chromium-browser") or "chromium"

def launch():
    for port in (9223, 9224, 9225, 9226):
        prof = "/tmp/mtcap-prof-%d" % port
        args = [CHROME, "--headless", "--disable-gpu", "--no-first-run",
                "--no-default-browser-check", "--window-size=736,460",
                "--remote-debugging-port=%d" % port,
                "--user-data-dir=" + prof, "about:blank"]
        proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(40):
            time.sleep(0.25)
            try:
                tabs = json.load(urllib.request.urlopen(
                    "http://127.0.0.1:%d/json" % port, timeout=2))
                pages = [t for t in tabs if t.get("type") == "page"]
                if pages:
                    return proc, pages[0]["webSocketDebuggerUrl"]
            except Exception:
                pass
        proc.kill()
    raise SystemExit("no chromium CDP port opened")

def main():
    os.makedirs(OUT, exist_ok=True)
    proc, ws_url = launch()
    digests = {}
    try:
        c = connect(ws_url, max_size=None); mid = [0]
        def send(m, p=None):
            mid[0] += 1
            c.send(json.dumps({"id": mid[0], "method": m, "params": p or {}}))
            while True:
                r = json.loads(c.recv(timeout=25))
                if r.get("id") == mid[0]:
                    return r
        send("Runtime.enable")
        def js(expr):
            r = send("Runtime.evaluate",
                     {"expression": expr, "returnByValue": True, "awaitPromise": True})
            return r.get("result", {}).get("result", {}).get("value")
        send("Page.navigate", {"url": BASE})
        time.sleep(3.0)
        def shot(name):
            r = send("Page.captureScreenshot", {"format": "png"})
            data = base64.b64decode(r["result"]["data"])
            path = os.path.join(OUT, name + ".png")
            open(path, "wb").write(data)
            import hashlib
            digests[name] = hashlib.md5(data).hexdigest()
            print("SHOT", name, len(data), "bytes", flush=True)
        # f1: tour auto-opens on a fresh profile
        shot("f1_tour")
        # f2: dismiss the tour
        js("(function(){var b=document.querySelector('[aria-label*=lose i]')"
           "||[].find.call(document.querySelectorAll('button'),"
           "function(x){return (x.textContent||'').trim()==='X'});"
           "if(b){b.click();return 'CLICKED'}return 'NOBTN'})()")
        time.sleep(0.8)
        shot("f2_desk")
        # f3: open the exam/mock area and bring the mock card in view
        js("(function(){var e=[].find.call(document.querySelectorAll('button'),"
           "function(x){return (x.textContent||'').trim()==='Exam'});"
           "if(e){e.click();return 'CLICKED'}return 'NOBTN'})()")
        time.sleep(1.6)
        js("(function(){var ns=document.querySelectorAll('.card,section,div');"
           "for(var i=0;i<ns.length;i++){var t=(ns[i].textContent||'').trim();"
           "if((t.indexOf('Mock')===0||t.indexOf('Exam')===0)&&t.length<60"
           "&&ns[i].querySelector('button')){ns[i].scrollIntoView({block:'start'});"
           "return 'OK'} }return 'NOEL'})()")
        time.sleep(0.9)
        shot("f3_mock")
        # f4: formula drill card
        js("(function(){var e=document.querySelector('[class*=fdrill]')"
           "||[].find.call(document.querySelectorAll('button'),"
           "function(x){return (x.textContent||'').indexOf('60s round')>-1});"
           "if(e){e.scrollIntoView({block:'start'});return 'OK'}return 'NOEL'})()")
        time.sleep(0.9)
        shot("f4_drill")
    finally:
        proc.kill()
    ok = len(set(digests.values())) == 4 and len(digests) == 4
    print("DISTINCT" if ok else "DUPLICATE", digests, flush=True)
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
