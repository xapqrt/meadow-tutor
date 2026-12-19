"""Meadow Tutor v3 — Speed & Accuracy Engines:
1. 3-Second Sanity-Check Reflex (dimensions, limiting cases, symmetry elimination via SymPy)
2. Ghost-Step Faded Derivations (progressive fade levels 1->3 on load-bearing pivot steps)
3. Silly-Error Autopsy & Pre-Flight Accuracy Checklist (4 failure modes, marks-lost tax, top-3 pre-flight)
4. 15-Second Exam Triage ("Skip-Sense" +4/-1 expected-value simulator)
"""
from __future__ import annotations

from functools import lru_cache
import json
import re
import time
from typing import Any

import sympy as sp

from . import curriculum, ledger, library, llm, sources, verify

SCHEMA = """
CREATE TABLE IF NOT EXISTS error_autopsy(
  id INTEGER PRIMARY KEY, doc_id INTEGER, concept TEXT,
  mode TEXT, note TEXT, marks_lost REAL DEFAULT 5.0, ts REAL
);
CREATE TABLE IF NOT EXISTS ghost_progress(
  id INTEGER PRIMARY KEY, doc_id INTEGER, idea_id INTEGER,
  fade_level INTEGER DEFAULT 1, streak INTEGER DEFAULT 0, ts REAL,
  UNIQUE(doc_id, idea_id)
);
CREATE TABLE IF NOT EXISTS triage_runs(
  id INTEGER PRIMARY KEY, doc_id INTEGER, total INTEGER,
  accuracy REAL, ev_gain REAL, ts REAL
);
CREATE TABLE IF NOT EXISTS chapter_labs(
  doc_id INTEGER, kind TEXT, data TEXT, ts REAL,
  PRIMARY KEY(doc_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_autopsy_ts ON error_autopsy(ts);
CREATE INDEX IF NOT EXISTS idx_triage_ts ON triage_runs(ts);
"""

SANITY_SCHEMA = {
    "type": "object",
    "properties": {
        "drills": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "topic": {"type": "string"},
                    "prompt": {"type": "string"},
                    "check_kind": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "correct_index": {"type": "integer"},
                    "eliminations": {"type": "array", "items": {"type": "string"}},
                    "invariant": {"type": "string"},
                },
                "required": ["id", "topic", "prompt", "check_kind", "options", "correct_index", "eliminations", "invariant"],
            },
        }
    },
    "required": ["drills"],
}

GHOST_SCHEMA = {
    "type": "object",
    "properties": {
        "derivations": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "title": {"type": "string"},
                    "steps": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "idx": {"type": "integer"},
                                "label": {"type": "string"},
                                "tex": {"type": "string"},
                                "answer": {"type": "string"},
                                "pivot": {"type": "boolean"},
                                "hint": {"type": "string"},
                            },
                            "required": ["idx", "label", "tex", "answer"],
                        },
                    },
                },
                "required": ["id", "title", "steps"],
            },
        }
    },
    "required": ["derivations"],
}

AUTOPSY_MODES = {
    "concept": "Concept gap",
    "misread": "Constraint misread (e.g. rest, diameter, smooth)",
    "algebra": "Algebra / sign / arithmetic slip",
    "guess": "Low-confidence +4/-1 guess",
}

SANITY_DRILLS: list[dict[str, Any]] = [
    {
        "id": "sd-incline-pulley",
        "topic": "Mechanics",
        "prompt": "Two masses m₁, m₂ connected over a frictionless pulley (Atwood machine). Which formula for acceleration a survives BOTH m₁ = m₂ → a = 0 AND m₂ → 0 → a = g?",
        "check_kind": "limit",
        "options": [
            "g(m₁ − m₂) / (m₁ + m₂)",
            "g(m₁ + m₂) / (m₁ − m₂)",
            "g(m₁ − m₂) / m₁",
            "g m₁ m₂ / (m₁ + m₂)²",
        ],
        "correct_index": 0,
        "eliminations": [
            "Survives both: m₁=m₂ gives 0, m₂→0 gives g.",
            "Blows up to ∞ when m₁=m₂ — killed in 1s.",
            "Fails symmetry: swapping m₁↔m₂ doesn't just flip sign.",
            "Gives a = g/4 when m₁=m₂ instead of 0 — killed.",
        ],
        "invariant": "Symmetry + Limiting cases (m₁=m₂, m₂→0)",
    },
    {
        "id": "sd-range-theta",
        "topic": "Kinematics",
        "prompt": "Horizontal range R of a projectile on level ground. Which expression survives dimensions [L] AND θ → 0 → R = 0 AND θ → 90° → R = 0?",
        "check_kind": "dimensions+limit",
        "options": [
            "u² sin(2θ) / g",
            "u sin(2θ) / g",
            "u² cos(2θ) / g",
            "u² tan(θ) / g",
        ],
        "correct_index": 0,
        "eliminations": [
            "[L²T⁻²]/[LT⁻²] = [L], vanishes at 0° and 90°.",
            "Dimensions give [T], not [L] — killed instantly.",
            "Gives R = u²/g at θ=0° (horizontal launch from ground!) — impossible.",
            "Blows up to ∞ as θ → 90° — killed.",
        ],
        "invariant": "Dimensions [L] + Boundary limits (0°, 90°)",
    },
    {
        "id": "sd-rolling-incline",
        "topic": "Rotational Mechanics",
        "prompt": "Acceleration of a rigid body (moment of inertia I = β mR²) rolling without slipping down angle θ. Check β → 0 (point mass sliding) → a = g sinθ:",
        "check_kind": "limit",
        "options": [
            "g sinθ / (1 + β)",
            "g sinθ · (1 + β)",
            "g sinθ / β",
            "g cosθ / (1 + β)",
        ],
        "correct_index": 0,
        "eliminations": [
            "β→0 gives g sinθ; larger β slows it down monotonically.",
            "Larger rotational inertia β would make it accelerate FASTER — absurd.",
            "Blows up to ∞ as β→0 — killed.",
            "Gives a = g at θ=0° (flat ground!) — killed.",
        ],
        "invariant": "Limiting case (β→0) + Monotonicity",
    },
    {
        "id": "sd-ring-axis",
        "topic": "Electrostatics",
        "prompt": "Electric field on the axis of a uniformly charged ring (radius R, charge Q) at distance x. Check x → 0 (center: E = 0) AND x ≫ R (point charge: kQ/x²):",
        "check_kind": "limit",
        "options": [
            "kQx / (x² + R²)^(3/2)",
            "kQR / (x² + R²)^(3/2)",
            "kQx / (x² + R²)",
            "kQ / (x² + R²)",
        ],
        "correct_index": 0,
        "eliminations": [
            "x=0 gives 0; x≫R gives kQx/x³ = kQ/x².",
            "Non-zero at x=0 (center of symmetric ring!) — impossible.",
            "x≫R falls as 1/x instead of 1/x² — fails Gauss's law.",
            "Non-zero at x=0 — fails symmetry.",
        ],
        "invariant": "Symmetry at x=0 + Far-field 1/x² limit",
    },
    {
        "id": "sd-lens-mirror",
        "topic": "Optics",
        "prompt": "Equivalent focal length F of two thin lenses (f₁, f₂) separated by distance d. Check d → 0 (contact: 1/f₁ + 1/f₂) AND dimensions [L⁻¹]:",
        "check_kind": "dimensions+limit",
        "options": [
            "1/F = 1/f₁ + 1/f₂ − d/(f₁ f₂)",
            "1/F = 1/f₁ + 1/f₂ − d/(f₁ + f₂)",
            "1/F = 1/f₁ + 1/f₂ − d²/(f₁ f₂)",
            "1/F = (f₁ + f₂)/(f₁ f₂ − d)",
        ],
        "correct_index": 0,
        "eliminations": [
            "d/(f₁f₂) has dimension [L]/[L²] = [L⁻¹], matches contact at d→0.",
            "d/(f₁+f₂) is dimensionless — cannot add to [L⁻¹].",
            "d²/(f₁f₂) is dimensionless — killed.",
            "Denominator mixes [L²] with [L] — dimensionally illegal.",
        ],
        "invariant": "Dimensional homogeneity + d→0 limit",
    },
]

GHOST_DERIVATIONS: list[dict[str, Any]] = [
    {
        "id": "gd-rolling-energy",
        "chapter_hint": "Rotational",
        "title": "Speed of a rolling cylinder at the bottom of an incline",
        "steps": [
            {"idx": 0, "label": "Energy conservation", "tex": r"mgh = \frac{1}{2}mv^2 + \frac{1}{2}I\omega^2", "answer": "mgh = 1/2 m v^2 + 1/2 I w^2"},
            {"idx": 1, "label": "No-slip constraint (PIVOT)", "tex": r"\omega = \frac{v}{R}", "answer": "v/R", "pivot": True, "hint": "Relate angular speed ω to linear speed v when rolling without slipping."},
            {"idx": 2, "label": "Substitute I = ½mR²", "tex": r"mgh = \frac{1}{2}mv^2 + \frac{1}{4}mv^2 = \frac{3}{4}mv^2", "answer": "3/4 m v^2", "hint": "Combine translational and rotational KE fractions."},
            {"idx": 3, "label": "Solve for v", "tex": r"v = \sqrt{\frac{4gh}{3}}", "answer": "sqrt(4*g*h/3)", "hint": "Isolate v from (3/4)v² = gh."},
        ],
    },
    {
        "id": "gd-binomial-middle",
        "chapter_hint": "Binomial",
        "title": "Greatest term in (1 + x)^n expansion",
        "steps": [
            {"idx": 0, "label": "Ratio of consecutive terms", "tex": r"\frac{T_{r+1}}{T_r} = \frac{n - r + 1}{r}|x|", "answer": "(n-r+1)/r * |x|"},
            {"idx": 1, "label": "Inequality condition (PIVOT)", "tex": r"\frac{T_{r+1}}{T_r} \ge 1 \iff r \le \frac{(n+1)|x|}{1+|x|}", "answer": "(n+1)*x/(1+x)", "pivot": True, "hint": "Set T_{r+1}/T_r >= 1 and solve for r."},
            {"idx": 2, "label": "Check integer vs non-integer", "tex": r"m = \left\lfloor \frac{(n+1)|x|}{1+|x|} \right\rfloor", "answer": "floor", "hint": "If the bound is an integer, two consecutive terms tie for greatest."},
            {"idx": 3, "label": "Greatest term index", "tex": r"T_{m+1}\text{ (and }T_m\text{ if bound is integer)}", "answer": "T_{m+1}"},
        ],
    },
    {
        "id": "gd-complex-rotation",
        "chapter_hint": "Complex",
        "title": "Coni's rotation theorem on the Argand plane",
        "steps": [
            {"idx": 0, "label": "Shift origin to pivot z₀", "tex": r"z_1 - z_0,\quad z_2 - z_0", "answer": "z1 - z0"},
            {"idx": 1, "label": "Divide & apply Euler rotation (PIVOT)", "tex": r"\frac{z_2 - z_0}{z_1 - z_0} = \frac{|z_2 - z_0|}{|z_1 - z_0|} e^{i\theta}", "answer": "exp(i*theta)", "pivot": True, "hint": "Multiplying a complex vector by e^(iθ) rotates it counterclockwise by θ."},
            {"idx": 2, "label": "Equilateral triangle case (θ = π/3)", "tex": r"\frac{z_2 - z_0}{z_1 - z_0} = e^{\pm i\pi/3}", "answer": "pi/3", "hint": "Equal lengths → modulus ratio is 1, angle is ±60°."},
            {"idx": 3, "label": "Symmetric identity", "tex": r"z_1^2 + z_2^2 + z_0^2 = z_1 z_2 + z_2 z_0 + z_0 z_1", "answer": "z1*z2 + z2*z0 + z0*z1"},
        ],
    },
]


def _init_accuracy(con):
    con.executescript(SCHEMA)


def db():
    return library.db_init("accuracy", _init_accuracy, ledger.db)


def _cached_lab(con, doc_id: int, kind: str) -> Any | None:
    row = con.execute("SELECT data FROM chapter_labs WHERE doc_id=? AND kind=?", (doc_id, kind)).fetchone()
    if not row or not row["data"]:
        return None
    try:
        return json.loads(row["data"])
    except Exception:
        return None


def _save_lab(con, doc_id: int, kind: str, data: Any) -> None:
    con.execute(
        "INSERT OR REPLACE INTO chapter_labs(doc_id, kind, data, ts) VALUES(?,?,?,?)",
        (doc_id, kind, json.dumps(data), time.time()),
    )
    con.commit()


def _chapter_context(con, doc_id: int, max_chars: int = 30000) -> tuple[str, str, str]:
    """Return (subject, chapter, context_text) capped to ~max_chars, preferring the concept map + module text."""
    doc = con.execute("SELECT id, subject, chapter, kind FROM documents WHERE id=?", (doc_id,)).fetchone()
    subject = (doc["subject"] if doc and doc["subject"] else "") or "JEE"
    chapter = (doc["chapter"] if doc and doc["chapter"] else "") or f"Document {doc_id}"
    ch_docs = sources.chapter_docs(con, doc_id, enabled_only=True) if doc else []
    mod_doc = next((d for d in ch_docs if d["kind"] == "module"), doc)
    target_id = mod_doc["id"] if mod_doc else doc_id

    parts: list[str] = []
    used = 0
    concepts = con.execute(
        "SELECT name, page_from, page_to, weight, traps FROM concepts WHERE doc_id=? ORDER BY idx",
        (target_id,),
    ).fetchall()
    if concepts:
        lines = ["CONCEPT MAP:"]
        for c in concepts:
            traps = ""
            try:
                t_list = json.loads(c["traps"] or "[]")
                if t_list:
                    traps = " | traps: " + "; ".join(str(x) for x in t_list[:2])
            except Exception:
                pass
            lines.append(f"- {c['name']} (p.{c['page_from']}-{c['page_to']}, {c['weight']}){traps}")
        cmap_txt = "\n".join(lines)
        parts.append(cmap_txt)
        used += len(cmap_txt)

    doc_order = [target_id] + [d["id"] for d in ch_docs if d["id"] != target_id]
    seen_pages = 0
    for did in doc_order:
        if used >= max_chars:
            break
        rows = con.execute(
            "SELECT n, COALESCE(clean, text) AS t FROM pages WHERE doc_id=? AND COALESCE(clean, text) IS NOT NULL ORDER BY n",
            (did,),
        ).fetchall()
        if not rows:
            continue
        header = "\n\nMODULE EXCERPTS:" if seen_pages == 0 else "\n\nWORKBOOK EXCERPTS:"
        parts.append(header)
        used += len(header)
        # Spread excerpt budget evenly across pages when doc is long
        budget = max_chars - used
        per_page = max(400, min(2200, budget // max(1, len(rows))))
        for r in rows:
            txt = re.sub(r"\s+", " ", r["t"] or "").strip()
            if not txt:
                continue
            chunk = f"\n[p{r['n']}] {txt[:per_page]}"
            if used + len(chunk) > max_chars:
                rem = max_chars - used
                if rem > 80:
                    parts.append(chunk[:rem])
                    used += rem
                break
            parts.append(chunk)
            used += len(chunk)
            seen_pages += 1
        if seen_pages > 0:
            break  # module pages were enough

    return subject, chapter, "".join(parts)[:max_chars]


# ---------------- 1. 3-Second Sanity-Check Reflex ----------------

def sanity_drills() -> list[dict[str, Any]]:
    return SANITY_DRILLS


def _normalize_sanity_drills(doc_id: int, raw: Any) -> list[dict[str, Any]]:
    items = raw.get("drills") if isinstance(raw, dict) else (raw if isinstance(raw, list) else None)
    if not isinstance(items, list):
        return []
    out: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        prompt = str(item.get("prompt") or "").strip()
        opts = [str(o).strip() for o in (item.get("options") or []) if str(o).strip()]
        elims = [str(e).strip() for e in (item.get("eliminations") or [])]
        try:
            ci = int(item.get("correct_index"))
        except (TypeError, ValueError):
            continue
        if not prompt or len(opts) != 4 or not (0 <= ci < 4):
            continue
        while len(elims) < 4:
            elims.append("Check the governing invariant or limiting case.")
        elims = elims[:4]
        did = str(item.get("id") or f"sd-ch{doc_id}-{i + 1}").strip()
        if did in seen_ids:
            did = f"sd-ch{doc_id}-{i + 1}"
        seen_ids.add(did)
        out.append({
            "id": did,
            "topic": str(item.get("topic") or "Chapter").strip(),
            "prompt": prompt,
            "check_kind": str(item.get("check_kind") or "limit").strip(),
            "options": opts,
            "correct_index": ci,
            "eliminations": elims,
            "invariant": str(item.get("invariant") or "Boundary / limiting-case check").strip(),
        })
    return out


async def chapter_sanity_drills(doc_id: int, refresh: bool = False) -> list[dict[str, Any]]:
    """Generate (and cache) 5 sanity-check reflex drills tailored to this chapter's content and subject."""
    con = db()
    if not refresh:
        cached = _cached_lab(con, doc_id, "sanity")
        if isinstance(cached, list) and cached:
            return cached

    subject, chapter, ctx = _chapter_context(con, doc_id, max_chars=30000)
    if not ctx.strip():
        return SANITY_DRILLS

    prompt = (
        f"You are designing 5 fast 5-second 'Sanity-Check Reflex' elimination drills for JEE Advanced.\n"
        f"Subject: {subject}\nChapter: {chapter}\n\n"
        "Every drill MUST come from THIS chapter's concepts and formulas below — never from unrelated chapters.\n"
        "Adapt the sanity check to the subject:\n"
        "- Physics: dimensions, limiting cases (m->0, theta->0, beta->0, r->oo), symmetry.\n"
        "- Chemistry: units, limiting cases (e.g. Δn=0 -> Kp=Kc, T->oo, α->0), sign conventions, direction of shift (Le Chatelier), stoichiometry/mass balance.\n"
        "- Maths: boundary/special values (n=0,1, x=0,1), degree/homogeneity, parity, domain, sign.\n\n"
        "Return exactly 5 drills. Each drill must have:\n"
        "- id: short unique slug\n"
        "- topic: short subtopic name from this chapter\n"
        "- prompt: crisp question naming the exact quick sanity check to apply\n"
        "- check_kind: e.g. 'limit', 'units+limit', 'sign', 'shift', 'symmetry', 'dimensions+limit'\n"
        "- options: array of EXACTLY 4 plain readable expression/answer strings (only 1 survives the check)\n"
        "- correct_index: integer 0..3 (vary it across drills, don't always put 0)\n"
        "- eliminations: array of EXACTLY 4 crisp 1-line explanations (one per option, matching index order)\n"
        "- invariant: short label for the invariant tested\n\n"
        f"{ctx}"
    )
    try:
        data = await llm.ask(prompt, schema=SANITY_SCHEMA, model="balanced", timeout=180)
        drills = _normalize_sanity_drills(doc_id, data)
    except Exception:
        drills = []

    if not drills:
        return SANITY_DRILLS
    _save_lab(con, doc_id, "sanity", drills)
    return drills


@lru_cache(maxsize=256)
def check_limit_invariant(expr_str: str, var_name: str, point: str, expected_str: str) -> dict[str, Any]:
    """Run an automated SymPy limiting-case check: lim_{var -> point} expr == expected."""
    try:
        expr = verify._parse(expr_str)
        sym = verify._NAMES.get(var_name) or sp.Symbol(var_name)
        p_norm = (point or "").strip().lower().replace("∞", "oo")
        if p_norm in ("oo", "+oo", "inf", "+inf", "infinity"):
            pt = sp.oo
        elif p_norm in ("-oo", "-inf", "-infinity"):
            pt = -sp.oo
        else:
            pt = verify._parse(point)
        e_norm = (expected_str or "").strip().lower().replace("∞", "oo")
        if e_norm in ("oo", "+oo", "inf", "+inf", "infinity"):
            exp_val = sp.oo
        elif e_norm in ("-oo", "-inf", "-infinity"):
            exp_val = -sp.oo
        else:
            exp_val = verify._parse(expected_str)
    except Exception as exc:
        raise ValueError(f"Could not parse limit expression: {exc}") from exc
    lim = sp.limit(expr, sym, pt)
    ok = (lim == exp_val) or (
        lim not in (sp.oo, -sp.oo, sp.zoo, sp.nan)
        and exp_val not in (sp.oo, -sp.oo, sp.zoo, sp.nan)
        and sp.simplify(lim - exp_val) == 0
    )
    return {
        "passed": bool(ok),
        "computed": sp.latex(lim),
        "expected": sp.latex(exp_val),
        "expr_latex": sp.latex(expr),
    }


# ---------------- 2. Ghost-Step Faded Derivations ----------------

def _pick_builtin_ghost(con, doc_id: int) -> dict[str, Any]:
    doc = con.execute("SELECT chapter, subject FROM documents WHERE id=?", (doc_id,)).fetchone()
    chap = (doc["chapter"] if doc else "").lower()
    return next((g for g in GHOST_DERIVATIONS if g["chapter_hint"].lower() in chap), GHOST_DERIVATIONS[0])


def _format_ghost(picked: dict[str, Any], fade_level: int, *, variant: int = 0, variant_count: int = 1, source: str = "builtin") -> dict[str, Any]:
    level = max(1, min(3, int(fade_level)))
    steps_raw = picked["steps"]
    pivot_idx = next((s["idx"] for s in steps_raw if s.get("pivot")), min(1, len(steps_raw) - 1))
    blank_set = {pivot_idx}
    if level >= 2:
        blank_set.add(min(len(steps_raw) - 1, pivot_idx + 1))
    if level >= 3:
        blank_set.add(max(0, pivot_idx - 1))
    steps = [
        {
            "idx": s["idx"],
            "label": s["label"],
            "tex": s["tex"],
            "blank": s["idx"] in blank_set,
            "pivot": bool(s.get("pivot")),
            "hint": s.get("hint", ""),
        }
        for s in steps_raw
    ]
    return {
        "id": picked["id"],
        "title": picked["title"],
        "fade_level": level,
        "steps": steps,
        "variant": variant,
        "variant_count": variant_count,
        "source": source,
    }


def _normalize_ghost_derivations(doc_id: int, raw: Any) -> list[dict[str, Any]]:
    items = raw.get("derivations") if isinstance(raw, dict) else (raw if isinstance(raw, list) else None)
    if not isinstance(items, list):
        return []
    builtin_ids = {g["id"] for g in GHOST_DERIVATIONS}
    out: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        raw_steps = item.get("steps") or []
        if not title or not isinstance(raw_steps, list):
            continue
        steps = []
        for s in raw_steps:
            if not isinstance(s, dict):
                continue
            label = str(s.get("label") or "").strip()
            tex = str(s.get("tex") or "").strip()
            answer = str(s.get("answer") or "").strip()
            if not label or not tex or not answer:
                continue
            steps.append({
                "idx": len(steps),
                "label": label,
                "tex": tex,
                "answer": answer,
                "pivot": bool(s.get("pivot")),
                "hint": str(s.get("hint") or "").strip(),
            })
        if len(steps) < 2:
            continue
        if not any(s["pivot"] for s in steps):
            steps[min(1, len(steps) - 1)]["pivot"] = True
        did = str(item.get("id") or f"gd-ch{doc_id}-{i + 1}").strip()
        if did in builtin_ids or did in seen_ids:
            did = f"gd-ch{doc_id}-{i + 1}"
        seen_ids.add(did)
        out.append({"id": did, "title": title, "steps": steps})
    return out


async def chapter_ghost_derivations(doc_id: int, refresh: bool = False) -> tuple[list[dict[str, Any]], str]:
    """Return (derivations, source) for a chapter, caching Gemini-generated ones in chapter_labs."""
    con = db()
    if not refresh:
        cached = _cached_lab(con, doc_id, "ghost")
        if isinstance(cached, list) and cached:
            return cached, "chapter"

    subject, chapter, ctx = _chapter_context(con, doc_id, max_chars=30000)
    if not ctx.strip():
        return [_pick_builtin_ghost(con, doc_id)], "builtin"

    prompt = (
        f"You are creating 2-3 multi-step 'Ghost-Step Faded Derivations' (or worked calculations) for JEE Advanced.\n"
        f"Subject: {subject}\nChapter: {chapter}\n\n"
        "Every derivation MUST come directly from THIS chapter's formulas, laws, or worked examples below.\n"
        "For each derivation:\n"
        "- id: short unique slug (e.g. 'gd-kp-kc')\n"
        "- title: crisp title of the derivation or worked calculation\n"
        "- steps: 3 to 5 ordered steps (idx starting at 0), each with:\n"
        "  - label: short step name\n"
        "  - tex: valid KaTeX/LaTeX expression WITHOUT $ delimiters\n"
        "  - answer: SHORT PLAIN ASCII expression/value the student can type easily and a SymPy/normalized checker accepts "
        "(e.g. 'Kc*(RT)^dn', 'exp(-dG/(R*T))', 'Kp = Kc', '2*x/(1-x)', '4.24'). NO LaTeX backslashes in answer!\n"
        "  - pivot: true on EXACTLY one load-bearing key step (usually idx 1 or 2), false elsewhere\n"
        "  - hint: concise 1-sentence hint without giving the full answer away\n\n"
        f"{ctx}"
    )
    try:
        data = await llm.ask(prompt, schema=GHOST_SCHEMA, model="balanced", timeout=180)
        derivs = _normalize_ghost_derivations(doc_id, data)
    except Exception:
        derivs = []

    if not derivs:
        return [_pick_builtin_ghost(con, doc_id)], "builtin"
    _save_lab(con, doc_id, "ghost", derivs)
    return derivs, "chapter"


def ghost_derivation(doc_id: int, fade_level: int = 1, variant: int = 0) -> dict[str, Any]:
    """Synchronous lookup: serves cached chapter ghost derivations if available, else built-in fallback."""
    con = db()
    cached = _cached_lab(con, doc_id, "ghost")
    if isinstance(cached, list) and cached:
        idx = int(variant) % len(cached)
        return _format_ghost(cached[idx], fade_level, variant=idx, variant_count=len(cached), source="chapter")
    return _format_ghost(_pick_builtin_ghost(con, doc_id), fade_level, variant=0, variant_count=1, source="builtin")


async def chapter_ghost_derivation(doc_id: int, fade_level: int = 1, variant: int = 0, refresh: bool = False) -> dict[str, Any]:
    """Async chapter-aware ghost derivation: generates & caches once per chapter, rotates via `variant`."""
    derivs, source = await chapter_ghost_derivations(doc_id, refresh=refresh)
    idx = int(variant) % len(derivs)
    return _format_ghost(derivs[idx], fade_level, variant=idx, variant_count=len(derivs), source=source)


def _norm_ghost(s: str) -> str:
    trans = str.maketrans({"−": "-", "–": "-", "—": "-", "×": "", "·": "", "Δ": "d"})
    out = (s or "").translate(trans).lower()
    out = out.replace("**", "^").replace("\\", "").replace("*", "").replace("{", "").replace("}", "").replace("_", "")
    return "".join(out.split())


def check_ghost_step(doc_id: int, deriv_id: str, step_idx: int, user_answer: str) -> dict[str, Any]:
    con = db()
    cached = _cached_lab(con, doc_id, "ghost") or []
    picked = next((g for g in cached if g.get("id") == deriv_id), None)
    if not picked:
        picked = next((g for g in GHOST_DERIVATIONS if g["id"] == deriv_id), None)
    if not picked:
        raise ValueError(f"Unknown derivation: {deriv_id}")
    step = next((s for s in picked["steps"] if s["idx"] == step_idx), None)
    if not step:
        raise ValueError("Invalid step index")
    expected = step["answer"]
    # Try SymPy equivalence first, then normalized token match
    ok = verify.check(user_answer, expected) is True
    if not ok:
        nu, ne = _norm_ghost(user_answer), _norm_ghost(expected)
        ok = bool(nu) and (nu == ne or (len(nu) >= 3 and nu in ne))
    con.execute(
        "INSERT INTO ghost_progress(doc_id, idea_id, fade_level, streak, ts) VALUES(?,?,1,?,?) "
        "ON CONFLICT(doc_id, idea_id) DO UPDATE SET streak=CASE WHEN ? THEN streak+1 ELSE 0 END, "
        "fade_level=CASE WHEN ? AND streak>=1 THEN MIN(3, fade_level+1) ELSE fade_level END, ts=?",
        (doc_id, step_idx, int(ok), time.time(), int(ok), int(ok), time.time()),
    )
    con.commit()
    return {"correct": ok, "expected_tex": step["tex"], "hint": step.get("hint", "")}


# ---------------- 3. Silly-Error Autopsy & Pre-Flight Checklist ----------------

def log_autopsy(doc_id: int, concept: str, mode: str, note: str = "", marks_lost: float = 5.0) -> dict[str, Any]:
    if mode not in AUTOPSY_MODES:
        raise ValueError(f"Unknown autopsy mode: {mode}")
    con = db()
    cur = con.execute(
        "INSERT INTO error_autopsy(doc_id, concept, mode, note, marks_lost, ts) VALUES(?,?,?,?,?,?)",
        (doc_id, concept[:120], mode, note[:240], float(marks_lost), time.time()),
    )
    con.commit()
    return {"id": cur.lastrowid, "mode": mode, "marks_lost": float(marks_lost)}


def preflight_checklist(doc_id: int | None = None, days: int = 7) -> dict[str, Any]:
    """Generate a 3-line Pre-Flight Accuracy Checklist strictly from this week's top marks-lost leaks."""
    con = db()
    cutoff = time.time() - days * 86400
    where = "WHERE ts >= ?" + (" AND doc_id = ?" if doc_id is not None else "")
    params: list = [cutoff] + ([doc_id] if doc_id is not None else [])
    rows = con.execute(
        f"SELECT mode, COUNT(*) n, COALESCE(SUM(marks_lost),0) lost FROM error_autopsy {where} GROUP BY mode ORDER BY lost DESC",
        params,
    ).fetchall()
    recent_notes = [
        dict(r) for r in con.execute(
            f"SELECT concept, mode, note, marks_lost FROM error_autopsy {where} ORDER BY ts DESC LIMIT 6",
            params,
        )
    ]
    total_lost = round(sum(r["lost"] for r in rows), 1)
    by_mode = [{"mode": r["mode"], "label": AUTOPSY_MODES.get(r["mode"], r["mode"]), "count": r["n"], "marks_lost": round(r["lost"], 1)} for r in rows]

    rules = {
        "misread": "Underline every constraint word (rest, smooth, diameter, non-conducting, ideal) before writing equation 1.",
        "algebra": "Run a 3-second dimension + θ→0 limit check before locking any final expression.",
        "guess": "Never mark a +4/-1 MCQ under 50% confidence unless you've eliminated at least 2 options.",
        "concept": "Pause 5 seconds to name the governing invariant (energy / momentum / Gauss / symmetry) before touching algebra.",
    }
    checklist = []
    for item in by_mode[:3]:
        checklist.append({
            "mode": item["mode"],
            "marks_lost": item["marks_lost"],
            "rule": rules.get(item["mode"], "Verify boundary conditions before finalizing."),
        })
    if not checklist:
        checklist = [
            {"mode": "misread", "marks_lost": 0, "rule": rules["misread"]},
            {"mode": "algebra", "marks_lost": 0, "rule": rules["algebra"]},
            {"mode": "guess", "marks_lost": 0, "rule": rules["guess"]},
        ]
    return {"days": days, "total_marks_lost": total_lost, "by_mode": by_mode, "checklist": checklist, "recent": recent_notes}


# ---------------- 4. 15-Second Exam Triage ("Skip-Sense" Simulator) ----------------

def _classify_difficulty(text: str) -> tuple[str, str]:
    """Heuristic ground-truth triage bucket for a JEE question: kill (<90s), round2 (2-4m), skip (poison trap)."""
    length = len(text or "")
    low = (text or "").lower()
    hard_signals = sum(1 for k in ("matrix", "paragraph", "match", "multi", "variable mass", "non-uniform", "coupled", "simultaneously", "minimum value of") if k in low)
    if length > 340 or hard_signals >= 2:
        return "skip", "Long multi-coupled setup — high time-sink risk in Round 1."
    if length > 160 or hard_signals == 1:
        return "round2", "Solvable cleanly in 2–4 min; park for Round 2 after easy kills."
    return "kill", "Short, direct invariant — high +4/min yield in Round 1."


def triage_sprint(doc_id: int | None = None, limit: int = 8) -> dict[str, Any]:
    con = db()
    if doc_id is not None:
        qs = curriculum.questions_for(doc_id, None, k=limit)
        if not qs:
            curriculum.ensure_built(doc_id)
    else:
        rows = con.execute("SELECT id, chapter_doc, label, concept, text FROM questions ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        qs = [dict(r) for r in rows]
    items = []
    for q in qs[:limit]:
        bucket, reason = _classify_difficulty(q.get("text") or "")
        items.append({
            "q_id": q["id"],
            "label": q.get("label") or f"Q{q['id']}",
            "concept": q.get("concept") or "",
            "text": q.get("text") or "",
            "ideal_bucket": bucket,
            "reason": reason,
        })
    out: dict[str, Any] = {"time_per_item": 15, "items": items}
    if doc_id is not None and not items:
        out["message"] = "No practice questions for this chapter yet; they are being built from your workbook."
    return out


def grade_triage(doc_id: int, decisions: list[dict[str, Any]]) -> dict[str, Any]:
    """Score 15-second triage decisions and compute projected +4/-1 expected-value gain."""
    correct = 0
    ev_gain = 0.0
    details = []
    for d in decisions:
        pick = d.get("pick")
        ideal = d.get("ideal_bucket")
        ok = pick == ideal
        if ok:
            correct += 1
            ev_gain += 4.0 if ideal == "kill" else (3.0 if ideal == "skip" else 2.0)
        else:
            # Sinking Round 1 into a skip trap costs the most (-4 EV)
            ev_gain -= 4.0 if (ideal == "skip" and pick == "kill") else 1.5
        details.append({"q_id": d.get("q_id"), "pick": pick, "ideal": ideal, "ok": ok})
    total = max(1, len(decisions))
    acc = round(correct / total, 2)
    con = db()
    con.execute("INSERT INTO triage_runs(doc_id, total, accuracy, ev_gain, ts) VALUES(?,?,?,?,?)",
                (doc_id, len(decisions), acc, round(ev_gain, 1), time.time()))
    con.commit()
    return {"total": len(decisions), "correct": correct, "accuracy": acc, "ev_gain": round(ev_gain, 1), "details": details}
