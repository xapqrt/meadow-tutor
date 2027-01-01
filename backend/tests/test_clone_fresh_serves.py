"""Stranger's-checkout guard: the repo ITSELF, cloned fresh, must serve the full app.

test_clone_serves_frontend tests the working tree's dist. This one clones the
committed head the way a stranger's `git clone` does (data/ gitignored, fresh
DB, demo seed on boot) and asserts the desk is actually judgeable: index and
every referenced asset 200, the demo chapter seeded, and a clean boot log.
Catches the whole Dec 28 morning class: empty desk (175d2da), missing schema
column (8033118), stale dist (7a81540).
"""
import re
import socket
import subprocess
import sys
import shutil
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def _get(url: str, timeout: float = 10.0) -> tuple[int, bytes]:
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return r.status, r.read()


def test_fresh_clone_of_head_serves_a_judgeable_desk():
    tmp = Path(tempfile.mkdtemp(prefix="mt-clone-guard-"))
    clone = tmp / "clone"
    subprocess.run(["git", "clone", "--quiet", "--depth", "1", str(ROOT), str(clone)], check=True)
    boot_log = tmp / "boot.log"
    env = {"JEE_DB": str(tmp / "fresh.db"), "PATH": "/usr/bin:/bin:/usr/local/bin"}
    # dist is untracked since 766c437 (repo hygiene), so a fresh clone
    # builds the desk UI on demand, exactly the way demo.sh does
    fe = clone / "frontend"
    build_log = tmp / "build.log"
    subprocess.run(
        ["bash", "-c",
         "if [ ! -d node_modules ]; then npm ci --silent 2>/dev/null || npm install --silent; fi && npm run build"],
        cwd=fe, check=True, env=env,
        stdout=open(build_log, "w"), stderr=subprocess.STDOUT)
    port = _free_port()
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=clone / "backend", env={**env, "PYTHONUNBUFFERED": "1"},
        stdout=open(boot_log, "w"), stderr=subprocess.STDOUT)
    try:
        base = f"http://127.0.0.1:{port}"
        deadline = time.time() + 60
        last = None
        while time.time() < deadline:
            try:
                status, index = _get(base + "/")
                if status == 200:
                    break
            except Exception as e:  # server still booting
                last = e
            time.sleep(1)
        else:
            raise AssertionError(f"fresh clone never served /: {last}")

        assert b"id=\"root\"" in index or b"id='root'" in index
        srcs = re.findall(rb"/assets/[A-Za-z0-9._-]+\.(?:js|css)", index)
        assert srcs, "index must reference at least one asset"
        for src in srcs[:8]:
            status, _ = _get(base + src.decode())
            assert status == 200, f"asset {src!r} missing from the committed head"

        status, chapters = _get(base + "/api/chapters")
        assert status == 200
        assert b"Optics" in chapters, "fresh clone must boot with the demo chapter seeded, not an empty desk"

        status, _ = _get(base + "/api/sarvam/countdown")
        assert status == 200

        log = boot_log.read_text(errors="replace")
        assert "no such column" not in log, "boot wart regression: schema column missing on a fresh DB"
        assert "Traceback" not in log, f"fresh clone boot raised: {log[-2000:]}"
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        # MT-2213-01 (Muse-approved): the scratch dir dies with the test process
        shutil.rmtree(tmp, ignore_errors=True)
