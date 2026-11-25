"""Manim Community videos from tiny specs: render locally (free), cache forever, reuse everywhere.

Cheap path: the teacher writes ```manim {"template": ..., params}``` (~100 tokens) -> one of our templates.
Rare path: {"template":"code","code": "..."} for ideas no template covers (Gemini writes the Scene).
Rendering runs under a macOS sandbox: no network, writes only to its own folder.
"""
from __future__ import annotations

import asyncio
import glob
import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
MANIM_DIR = ROOT / "manim"
OUT = ROOT / "data" / "anim"
PY = MANIM_DIR / ".venv" / "bin" / "python"
_locks: dict[str, asyncio.Lock] = {}
_sem = asyncio.Semaphore(2)  # at most two renders at once


def key(spec: dict) -> str:
    return hashlib.sha1(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:16]


def path_for(spec: dict) -> Path:
    return OUT / f"{key(spec)}.mp4"


def _env() -> dict:
    tex = glob.glob(str(Path.home() / "Library/TinyTeX/bin/*"))
    env = {**os.environ, "PATH": ":".join(tex + [os.environ.get("PATH", "")])}
    return env


_BY_FIELD = [("rows", "pascal"), ("lines", "steps"), ("ops", "argand"), ("expr", "graph"), ("vectors", "vectors"),
             ("items", "points"), ("levels", "levels"), ("charges", "field"), ("wavelength", "wave"), ("omega", "shm"),
             ("kf", "equilibrium"), ("angle", "projectile"), ("intervals", "numberline")]


def infer_template(spec: dict) -> dict:
    """Gemini sometimes leaves out "template" (e.g. {"rows": 6, "highlight": ...}): pick it from the fields, or the
    default scene draws nonsense."""
    if spec.get("template"):
        return spec
    for field, t in _BY_FIELD:
        if field in spec:
            return {**spec, "template": t}
    if "n" in spec and "r" in spec:
        return {**spec, "template": "brackets"}
    return {**spec, "template": "steps"}


async def render(spec: dict, quality: str = "m") -> Path:
    spec = infer_template(spec)
    out = path_for(spec)
    if out.exists():
        return out
    k = key(spec)
    lock = _locks.setdefault(k, asyncio.Lock())
    async with lock, _sem:
        if out.exists():
            return out
        work = OUT / f"work-{k}"
        work.mkdir(parents=True, exist_ok=True)
        if spec.get("template") == "code":
            src = work / "scene.py"
            src.write_text("from manim import *\nimport numpy as np\nconfig.background_color = '#f7faf4'\n" + spec.get("code", ""))
            scene = "Render"
        else:
            src, scene = MANIM_DIR / "templates.py", "Render"
        home = str(Path.home())
        profile = work / "sandbox.sb"
        profile.write_text(f"""(version 1)
(allow default)
(deny network*)
(deny file-write* (subpath "{home}"))
(allow file-write* (subpath "{work}") (subpath "{home}/Library/Caches") (subpath "{home}/Library/TinyTeX")
  (subpath "{home}/.cache") (subpath "{home}/Library/Fonts"))""")
        proc = await asyncio.create_subprocess_exec(
            "/usr/bin/sandbox-exec", "-f", str(profile), str(PY), "-m", "manim", f"-q{quality}", "--disable_caching",
            "--media_dir", str(work), "-o", "video.mp4", str(src), scene,
            cwd=work, env={**_env(), "SPEC": json.dumps(spec)},
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        log, _ = await asyncio.wait_for(proc.communicate(), 600)
        vids = sorted(work.rglob("video.mp4"))
        if proc.returncode != 0 or not vids:
            raise RuntimeError(log.decode(errors="replace")[-600:])
        vids[0].replace(out)
        return out
