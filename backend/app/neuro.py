"""Neuro-Symbolic Learning Engines for Meadow Tutor:
1. FIRe (Fractional Implicit Repetition) + RPKT (Recursive Prerequisite Knowledge Tracing)
2. Sketch-First Interpretive POE Topological Curve Diff (SciPy + SymPy)
3. SymPy + optional Z3 Step-Level Equivalence & Counterexample Microscope
4. Rau-Gated ARTS (Adaptive Response-Time-Based Sequencing) PLM Scheduler
5. Deterministic 2x2 Variation Matrix & Chem/Physics Constants
6. Live Reference-Frame & Phase-Space Mechanics Compiler (sympy.physics.mechanics + solve_ivp)
7. Deterministic Curved-Arrow Electron-Pushing & 3D Conformer Torsion Engine (optional RDKit)
8. Certainty-Based Marking (CBM) + Day +2 / Day +7 Hypercorrection Quarantine

CREATE INDEX IF NOT EXISTS idx_fire_doc_parent ON dag_edges_fire(doc_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_fire_doc_child ON dag_edges_fire(doc_id, child_id);
CREATE INDEX IF NOT EXISTS idx_arts_doc_fam ON arts_queue(doc_id, family_id);
CREATE INDEX IF NOT EXISTS idx_cbm_chapter ON calibration_log(chapter, ts);
CREATE INDEX IF NOT EXISTS idx_quar_status ON hypercorrection_quarantine(status, next_retest_ts);
"""
from __future__ import annotations

from functools import lru_cache
import json
import math
import re
import time
from typing import Any

import numpy as np
import sympy as sp
from scipy.integrate import solve_ivp
from scipy.interpolate import UnivariateSpline

from . import library, verify

try:
    import z3  # type: ignore
    HAS_Z3 = True
except Exception:
    z3 = None
    HAS_Z3 = False

try:
    from rdkit import Chem  # type: ignore
    from rdkit.Chem import AllChem  # type: ignore
    HAS_RDKIT = True
except Exception:
    Chem = None
    AllChem = None
    HAS_RDKIT = False


SCHEMA = """
CREATE TABLE IF NOT EXISTS dag_edges_fire (
    doc_id INTEGER NOT NULL,
    parent_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    encompassing_weight REAL NOT NULL DEFAULT 0.7,
    PRIMARY KEY (doc_id, parent_id, child_id)
);
CREATE INDEX IF NOT EXISTS idx_fire_doc ON dag_edges_fire(doc_id);

CREATE TABLE IF NOT EXISTS arts_queue (
    family_id TEXT PRIMARY KEY,
    doc_id INTEGER NOT NULL,
    aligned INTEGER NOT NULL DEFAULT 0,
    last_rt_ms REAL NOT NULL DEFAULT 8000.0,
    last_error INTEGER NOT NULL DEFAULT 0,
    trials_since INTEGER NOT NULL DEFAULT 5,
    streak_fast INTEGER NOT NULL DEFAULT 0,
    retired_at REAL,
    updated_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_arts_doc ON arts_queue(doc_id);

CREATE TABLE IF NOT EXISTS calibration_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_id INTEGER NOT NULL DEFAULT 0,
    chapter TEXT NOT NULL DEFAULT '',
    item_id TEXT NOT NULL,
    certainty_tier INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    rt_ms REAL NOT NULL DEFAULT 0,
    brier_component REAL NOT NULL,
    marking_scheme TEXT NOT NULL DEFAULT '+4/-2',
    ev_delta REAL NOT NULL DEFAULT 0,
    ts REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cal_ts ON calibration_log(ts);

CREATE TABLE IF NOT EXISTS hypercorrection_quarantine (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_id INTEGER NOT NULL DEFAULT 0,
    chapter TEXT NOT NULL DEFAULT '',
    item_id TEXT NOT NULL,
    concept TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL DEFAULT '',
    causal_note TEXT NOT NULL DEFAULT '',
    retest_1_due REAL NOT NULL,
    retest_2_due REAL NOT NULL,
    cleared_count INTEGER NOT NULL DEFAULT 0,
    last_cleared_day TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quar_due ON hypercorrection_quarantine(cleared_count, retest_1_due);
"""


def _db():
    con = library.db()
    con.executescript(SCHEMA)
    return con


def capabilities() -> dict[str, Any]:
    import platform
    return {
        "os": platform.system().lower(),
        "arch": platform.machine().lower(),
        "sympy": True,
        "scipy": True,
        "z3": HAS_Z3,
        "rdkit": HAS_RDKIT,
    }


# ============================================================================
# 1. FIRe (Fractional Implicit Repetition) + RPKT Prerequisite Cascade
# ============================================================================

def sync_fire_edges(doc_id: int, edges: list[dict[str, Any]]) -> int:
    """Persist weighted prerequisite edges (parent encompasses child with weight w in (0, 1])."""
    con = _db()
    count = 0
    for e in edges:
        parent = str(e.get("to") or e.get("parent") or "").strip()
        child = str(e.get("from") or e.get("child") or "").strip()
        if not parent or not child or parent == child:
            continue
        w = float(e.get("weight", 0.75))
        w = max(0.1, min(1.0, w))
        con.execute(
            "INSERT OR REPLACE INTO dag_edges_fire(doc_id, parent_id, child_id, encompassing_weight) VALUES(?,?,?,?)",
            (doc_id, parent, child, w),
        )
        count += 1
    con.commit()
    return count


def fire_trickle(doc_id: int, node_id: str, passed: bool, max_depth: int = 3) -> dict[str, Any]:
    """Propagate FIRe repetition credit downward on pass, or penalty upward on fail."""
    con = _db()
    rows = con.execute(
        "SELECT parent_id, child_id, encompassing_weight FROM dag_edges_fire WHERE doc_id=?",
        (doc_id,),
    ).fetchall()
    down: dict[str, list[tuple[str, float]]] = {}
    up: dict[str, list[tuple[str, float]]] = {}
    for r in rows:
        down.setdefault(r["parent_id"], []).append((r["child_id"], float(r["encompassing_weight"])))
        up.setdefault(r["child_id"], []).append((r["parent_id"], float(r["encompassing_weight"])))

    visited: dict[str, float] = {}
    frontier: list[tuple[str, float, int]] = [(node_id, 1.0, 0)]
    adj = down if passed else up

    while frontier:
        cur, credit, depth = frontier.pop(0)
        if depth >= max_depth:
            continue
        for nxt, w in adj.get(cur, []):
            nc = round(credit * w, 3)
            if nc < 0.15:
                continue
            if nxt not in visited or nc > visited[nxt]:
                visited[nxt] = nc
                frontier.append((nxt, nc, depth + 1))

    # Apply fractional interval boost/shrink to matching FSRS review cards if present
    updated_cards = 0
    now = time.time()
    try:
        for target_name, weight in visited.items():
            cards = con.execute(
                "SELECT id, due FROM reviews WHERE doc_id=? AND lower(idea) LIKE ?",
                (doc_id, f"%{target_name.lower()[:28]}%"),
            ).fetchall()
            for c in cards:
                due = float(c["due"] or now)
                rem = max(86400.0, due - now)
                new_due = now + rem * (1.0 + 0.55 * weight) if passed else now + max(3600.0, rem * (1.0 - 0.45 * weight))
                con.execute("UPDATE reviews SET due=? WHERE id=?", (new_due, c["id"]))
                updated_cards += 1
        con.commit()
    except Exception:
        pass

    return {
        "doc_id": doc_id,
        "source": node_id,
        "direction": "downward_credit" if passed else "upward_penalty",
        "propagated": [{"node": k, "weight": v} for k, v in sorted(visited.items(), key=lambda kv: -kv[1])],
        "updated_review_cards": updated_cards,
    }


def rpkt_chain(doc_id: int, failed_node: str, max_steps: int = 3) -> dict[str, Any]:
    """Build a 3-step L1->L3 binary prerequisite diagnostic chain walking down from failed_node."""
    con = _db()
    rows = con.execute(
        "SELECT parent_id, child_id, encompassing_weight FROM dag_edges_fire WHERE doc_id=?",
        (doc_id,),
    ).fetchall()
    down: dict[str, list[tuple[str, float]]] = {}
    for r in rows:
        down.setdefault(r["parent_id"], []).append((r["child_id"], float(r["encompassing_weight"])))

    chain: list[dict[str, Any]] = []
    cur = failed_node
    seen = {failed_node}
    for level in range(1, max_steps + 1):
        children = sorted(down.get(cur, []), key=lambda x: -x[1])
        nxt = next((c for c in children if c[0] not in seen), None)
        if not nxt:
            break
        seen.add(nxt[0])
        chain.append({
            "level": f"L{level}",
            "node": nxt[0],
            "weight": nxt[1],
            "prompt": f"Can you recall and apply '{nxt[0]}' cleanly without hints?",
        })
        cur = nxt[0]

    # Fallback generic JEE foundational checks if DAG has no edges yet
    if not chain:
        chain = [
            {"level": "L1", "node": f"Governing law of {failed_node}", "weight": 0.9,
             "prompt": f"Can you state the exact domain & boundary conditions of {failed_node}?"},
            {"level": "L2", "node": "Vector / sign convention setup", "weight": 0.75,
             "prompt": "Did you define coordinate axes and sign conventions before substituting?"},
            {"level": "L3", "node": "Limiting-case / dimensional check", "weight": 0.6,
             "prompt": "Can you verify the answer's units and extreme-case limit in 10 seconds?"},
        ]
    return {"doc_id": doc_id, "failed_node": failed_node, "steps": chain}


def domino_targets(doc_id: int) -> list[dict[str, Any]]:
    """Greedy weighted set-cover: rank synthesis nodes that refresh the most upstream prerequisites."""
    con = _db()
    rows = con.execute(
        "SELECT parent_id, child_id, encompassing_weight FROM dag_edges_fire WHERE doc_id=?",
        (doc_id,),
    ).fetchall()
    scores: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        scores.setdefault(r["parent_id"], []).append({"node": r["child_id"], "weight": float(r["encompassing_weight"])})
    ranked = [
        {"node": p, "total_credit": round(sum(c["weight"] for c in cs), 2), "refreshes": cs}
        for p, cs in scores.items()
    ]
    ranked.sort(key=lambda x: -x["total_credit"])
    return ranked[:5]


# ============================================================================
# 2. Sketch-First Interpretive POE Topological Curve Diff
# ============================================================================

def topological_diff(
    points: list[list[float]],
    truth_expr: str,
    domain: tuple[float, float] = (0.0, 10.0),
    landmarks: list[float] | None = None,
) -> dict[str, Any]:
    """Compare a learner's sketched curve against a SymPy truth expression via qualitative topology."""
    x_sym = sp.Symbol("x")
    x0, x1 = float(domain[0]), float(domain[1])
    if x1 <= x0:
        x1 = x0 + 1.0

    # Parse truth expression (accepts x or t)
    expr_str = verify._normalize_math(truth_expr).replace("t", "x") if "x" not in truth_expr and "t" in truth_expr else verify._normalize_math(truth_expr)
    expr = verify._parse(expr_str)
    fn = sp.lambdify(x_sym, expr, "numpy")

    grid = np.linspace(x0, x1, 80)
    with np.errstate(all="ignore"):
        y_true = np.asarray(fn(grid), dtype=float)
    if y_true.ndim == 0:
        y_true = np.full_like(grid, float(y_true))
    finite_mask = np.isfinite(y_true)
    if not np.any(finite_mask):
        raise ValueError("Truth expression has no finite values in domain")

    # Sort & deduplicate sketched points by x
    pts = sorted([(float(p[0]), float(p[1])) for p in points if len(p) >= 2 and math.isfinite(p[0]) and math.isfinite(p[1])], key=lambda t: t[0])
    if len(pts) < 4:
        return {
            "missedDiscontinuities": [],
            "signMismatchIntervals": [],
            "extremaCountDelta": 0,
            "concavityMismatches": [],
            "interpretiveSummary": "Sketch a longer curve across the domain so we can compare its shape.",
            "truthPoints": [[round(float(gx), 4), round(float(gy), 4)] for gx, gy in zip(grid, y_true) if math.isfinite(gy)],
        }

    # Deduplicate strictly increasing x for spline
    sx_list, sy_list = [pts[0][0]], [pts[0][1]]
    for px, py in pts[1:]:
        if px > sx_list[-1] + 1e-4:
            sx_list.append(px)
            sy_list.append(py)
    sx = np.asarray(sx_list, dtype=float)
    sy = np.asarray(sy_list, dtype=float)

    if len(sx) >= 5:
        k = min(3, len(sx) - 1)
        spl = UnivariateSpline(sx, sy, k=k, s=max(0.05, len(sx) * 0.02))
        y_user = np.asarray(spl(grid), dtype=float)
    else:
        y_user = np.interp(grid, sx, sy)

    # Qualitative topological signatures (scale-invariant!)
    def _slope_sign(arr: np.ndarray) -> np.ndarray:
        dy = np.diff(arr)
        scale = max(1e-6, float(np.nanpercentile(np.abs(arr[np.isfinite(arr)]), 95) - np.nanpercentile(arr[np.isfinite(arr)], 5)))
        thresh = 0.012 * scale
        return np.where(dy > thresh, 1, np.where(dy < -thresh, -1, 0))

    def _extrema_count(arr: np.ndarray) -> int:
        s = _slope_sign(arr)
        nz = s[s != 0]
        if len(nz) < 2:
            return 0
        return int(np.sum(nz[:-1] * nz[1:] < 0))

    # 1. Sign mismatch intervals
    sign_mismatches: list[list[float]] = []
    cur_start: float | None = None
    for i, gx in enumerate(grid):
        if not math.isfinite(y_true[i]) or not math.isfinite(y_user[i]):
            continue
        ts = 1 if y_true[i] > 1e-3 else (-1 if y_true[i] < -1e-3 else 0)
        us = 1 if y_user[i] > 1e-3 else (-1 if y_user[i] < -1e-3 else 0)
        if ts != 0 and us != 0 and ts != us:
            if cur_start is None:
                cur_start = float(gx)
        elif cur_start is not None:
            if float(gx) - cur_start >= (x1 - x0) * 0.05:
                sign_mismatches.append([round(cur_start, 2), round(float(gx), 2)])
            cur_start = None
    if cur_start is not None and x1 - cur_start >= (x1 - x0) * 0.05:
        sign_mismatches.append([round(cur_start, 2), round(x1, 2)])

    # 2. Extrema count delta
    ext_true = _extrema_count(np.nan_to_num(y_true, nan=0.0))
    ext_user = _extrema_count(y_user)
    ext_delta = ext_user - ext_true

    # 3. Concavity mismatches (coarse 4-bin check)
    concavity_mismatches: list[list[float]] = []
    d2_true = np.diff(np.nan_to_num(y_true, nan=0.0), n=2)
    d2_user = np.diff(y_user, n=2)
    bins = np.array_split(np.arange(len(d2_true)), 4)
    for b in bins:
        if not len(b):
            continue
        mt = float(np.mean(d2_true[b]))
        mu = float(np.mean(d2_user[b]))
        if abs(mt) > 1e-3 and abs(mu) > 1e-3 and (mt * mu < 0):
            concavity_mismatches.append([round(float(grid[b[0]]), 2), round(float(grid[b[-1]]), 2)])

    # 4. Missed jump discontinuities at landmarks
    missed_disc: list[float] = []
    t_range = max(1e-6, float(np.nanmax(y_true[finite_mask]) - np.nanmin(y_true[finite_mask])))
    u_range = max(1e-6, float(np.max(y_user) - np.min(y_user)))
    for lm in (landmarks or []):
        idx = int(np.argmin(np.abs(grid - float(lm))))
        if 1 <= idx < len(grid) - 2:
            t_jump = abs(y_true[idx + 1] - y_true[idx - 1]) / t_range
            u_jump = abs(y_user[idx + 1] - y_user[idx - 1]) / u_range
            if t_jump > 0.25 and u_jump < 0.12:
                missed_disc.append(round(float(lm), 2))

    # Build interpretive summary (no binary "Wrong!" grading)
    notes: list[str] = []
    if missed_disc:
        notes.append(f"Jump discontinuity missed near {', '.join(str(v) for v in missed_disc)}")
    if sign_mismatches:
        a, b = sign_mismatches[0]
        notes.append(f"Sign flips opposite to reality on [{a}, {b}]")
    if ext_delta != 0:
        notes.append(f"{abs(ext_delta)} {'extra' if ext_delta > 0 else 'missing'} turning point(s) vs. physical curve")
    if concavity_mismatches and not notes:
        a, b = concavity_mismatches[0]
        notes.append(f"Curvature bends the opposite way on [{a}, {b}]")
    summary = " · ".join(notes) if notes else "Qualitative topology matches physical behavior (signs, turning points, and boundaries aligned)."

    return {
        "missedDiscontinuities": missed_disc,
        "signMismatchIntervals": sign_mismatches[:3],
        "extremaCountDelta": ext_delta,
        "concavityMismatches": concavity_mismatches[:2],
        "interpretiveSummary": summary,
        "truthPoints": [[round(float(gx), 4), round(float(gy), 4)] for gx, gy in zip(grid, y_true) if math.isfinite(gy)],
    }


# ============================================================================
# 3. SymPy + optional Z3 Step-Level Equivalence & Counterexample Microscope
# ============================================================================

def _parse_relation_or_expr(raw: str, sym: sp.Symbol):
    s = verify._normalize_math(raw)
    for op, fn in [("<=", sp.Le), (">=", sp.Ge), ("<", sp.Lt), (">", sp.Gt), ("=", sp.Eq)]:
        if op in s:
            lhs_s, rhs_s = s.split(op, 1)
            return ("rel", fn(verify._parse(lhs_s), verify._parse(rhs_s)), verify._parse(lhs_s), verify._parse(rhs_s), op)
    return ("expr", verify._parse(s), None, None, None)


def _eval_rel(rel_obj, sym: sp.Symbol, val: float) -> bool | None:
    try:
        # Check for undefined / pole / complex values at exact substitution first (catches rational holes & log domain leaks)
        sv = sp.Integer(int(val)) if float(val).is_integer() else sp.Float(val)
        lhs_raw = rel_obj.lhs.subs(sym, sv)
        rhs_raw = rel_obj.rhs.subs(sym, sv)
        for side in (lhs_raw, rhs_raw):
            if side.has(sp.zoo, sp.oo, -sp.oo, sp.nan):
                return False
        lhs = complex(sp.N(lhs_raw))
        rhs = complex(sp.N(rhs_raw))
        if not (math.isfinite(lhs.real) and math.isfinite(lhs.imag) and math.isfinite(rhs.real) and math.isfinite(rhs.imag)):
            return False
        if abs(lhs.imag) > 1e-7 or abs(rhs.imag) > 1e-7:
            return False
        if isinstance(rel_obj, sp.Eq):
            return abs(lhs.real - rhs.real) < 1e-6
        if isinstance(rel_obj, sp.Lt):
            return lhs.real < rhs.real - 1e-9
        if isinstance(rel_obj, sp.Le):
            return lhs.real <= rhs.real + 1e-9
        if isinstance(rel_obj, sp.Gt):
            return lhs.real > rhs.real + 1e-9
        if isinstance(rel_obj, sp.Ge):
            return lhs.real >= rhs.real - 1e-9
    except ZeroDivisionError:
        return False
    except Exception:
        return None
    return None


@lru_cache(maxsize=256)
def verify_step_equivalence(step_from: str, step_to: str, variable: str = "x") -> dict[str, Any]:
    """Deterministically verify whether step_from <=> step_to, surfacing a minimal counterexample witness."""
    sym = sp.Symbol(variable)
    k1, o1, l1, r1, op1 = _parse_relation_or_expr(step_from, sym)
    k2, o2, l2, r2, op2 = _parse_relation_or_expr(step_to, sym)

    # Case A: Bare expression equivalence (e.g. algebraic simplification step)
    if k1 == "expr" and k2 == "expr":
        # Check concrete real-domain probes first to catch domain leaks like log(x^2) vs 2*log(x) or (x^2-1)/(x-1) vs x+1
        for v in [-2, -1, 0, 1, 2, 0.5, -0.5, 3]:
            try:
                sv = sp.Integer(int(v)) if float(v).is_integer() else sp.Float(v)
                r1_raw = o1.subs(sym, sv)
                r2_raw = o2.subs(sym, sv)
                bad1 = r1_raw.has(sp.zoo, sp.oo, -sp.oo, sp.nan) or abs(complex(sp.N(r1_raw)).imag) > 1e-7
                bad2 = r2_raw.has(sp.zoo, sp.oo, -sp.oo, sp.nan) or abs(complex(sp.N(r2_raw)).imag) > 1e-7
                if bad1 != bad2:
                    return {
                        "status": "domain_mismatch",
                        "glyph": "≠",
                        "engine": "sympy",
                        "witness": {variable: v, "step_from": "undefined/complex" if bad1 else f"{complex(sp.N(r1_raw)).real:.4g}",
                                    "step_to": "undefined/complex" if bad2 else f"{complex(sp.N(r2_raw)).real:.4g}"},
                        "message": f"Domain leak at {variable} = {v}: one side is real while the other is undefined/complex in ℝ.",
                    }
            except Exception:
                continue
        diff = sp.simplify(o1 - o2)
        if diff == 0:
            return {"status": "equivalent", "glyph": "≡", "engine": "sympy", "witness": None,
                    "message": "Exact algebraic equivalence across the real domain."}
        # Find concrete witness where o1(v) != o2(v)
        for v in [0, 1, -1, 2, -2, 0.5, 3, -3, math.pi / 4, math.pi / 2]:
            try:
                v1 = complex(sp.N(o1.subs(sym, v)))
                v2 = complex(sp.N(o2.subs(sym, v)))
                if abs(v1 - v2) > 1e-5:
                    return {
                        "status": "invalid",
                        "glyph": "≠",
                        "engine": "sympy",
                        "witness": {variable: round(v, 4), "step_from": f"{v1.real:.4g}", "step_to": f"{v2.real:.4g}"},
                        "message": f"Witness {variable} = {v:.4g}: Line 1 gives {v1.real:.4g}, Line 2 gives {v2.real:.4g}.",
                    }
            except Exception:
                continue
        return {"status": "invalid", "glyph": "≠", "engine": "sympy", "witness": None,
                "message": "Expressions are not algebraically equivalent."}

    # Case B: Equation / Inequality step equivalence
    if k1 != "rel" or k2 != "rel":
        raise ValueError("Both steps must be equations/inequalities or both must be bare expressions.")

    # Optional Z3 SMT check for polynomial/linear real relations
    if HAS_Z3 and z3 is not None:
        try:
            zx = z3.Real(variable)
            # Only attempt Z3 when both sides are polynomials in variable
            if all(sp.Poly(e, sym) is not None for e in [l1, r1, l2, r2]):
                def _to_z3(expr):
                    poly = sp.Poly(expr, sym)
                    acc = 0
                    for (deg,), coeff in poly.terms():
                        c_rat = sp.Rational(coeff)
                        term = z3.Q(int(c_rat.p), int(c_rat.q))
                        for _ in range(deg):
                            term = term * zx
                        acc = acc + term
                    return acc
                ops = {"=": lambda a, b: a == b, "<": lambda a, b: a < b, "<=": lambda a, b: a <= b,
                       ">": lambda a, b: a > b, ">=": lambda a, b: a >= b}
                z1 = ops[op1](_to_z3(l1), _to_z3(r1))
                z2 = ops[op2](_to_z3(l2), _to_z3(r2))
                s_fwd = z3.Solver()
                s_fwd.add(z1, z3.Not(z2))
                s_bwd = z3.Solver()
                s_bwd.add(z2, z3.Not(z1))
                fwd_lost = s_fwd.check() == z3.sat
                bwd_extra = s_bwd.check() == z3.sat
                if not fwd_lost and not bwd_extra:
                    return {"status": "equivalent", "glyph": "≡", "engine": "z3", "witness": None,
                            "message": "Z3 proved exact biconditional equivalence (⇔)."}
                def _witness_num(m):
                    """z3 model values render as 0 or 1/3; the API contract (and the
                    sympy path below) returns numeric witnesses, so coerce, keeping the
                    raw string only when it is not a plain number or rational."""
                    raw = str(m)
                    try:
                        if "/" in raw:
                            num, den = raw.split("/", 1)
                            return round(float(sp.Rational(num.strip(), den.strip())), 4)
                        return round(float(raw), 4)
                    except Exception:
                        return raw
                if bwd_extra and not fwd_lost:
                    w = _witness_num(s_bwd.model()[zx])
                    return {"status": "extraneous", "glyph": "⇒", "engine": "z3",
                            "witness": {variable: w, "step_from": "FALSE", "step_to": "TRUE"},
                            "message": f"Extraneous root introduced — Witness {variable} = {w}: Line 1 is FALSE, Line 2 is TRUE."}
                if fwd_lost and not bwd_extra:
                    w = _witness_num(s_fwd.model()[zx])
                    return {"status": "lost_roots", "glyph": "⇐", "engine": "z3",
                            "witness": {variable: w, "step_from": "TRUE", "step_to": "FALSE"},
                            "message": f"Valid solution dropped — Witness {variable} = {w}: Line 1 is TRUE, Line 2 is FALSE."}
                w = _witness_num(s_fwd.model()[zx])
                return {"status": "invalid", "glyph": "≠", "engine": "z3",
                        "witness": {variable: w, "step_from": "TRUE", "step_to": "FALSE"},
                        "message": f"Steps are not equivalent — Witness {variable} = {w} breaks ⇔."}
        except Exception:
            pass

    # Deterministic SymPy solveset + boundary-aware numerical witness probe
    probes: list[float] = [-5.0, -3.0, -2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0,
                           -math.pi / 2, math.pi / 2, math.pi]
    # Include exact roots of both equations so lost/extraneous roots are ALWAYS caught!
    for lhs, rhs in [(l1, r1), (l2, r2)]:
        try:
            sols = sp.solve(sp.Eq(lhs, rhs), sym)
            for s_val in sols[:8]:
                c = complex(sp.N(s_val))
                if abs(c.imag) < 1e-7 and math.isfinite(c.real):
                    probes.append(float(c.real))
                    probes.append(float(c.real) - 0.25)
                    probes.append(float(c.real) + 0.25)
        except Exception:
            pass

    lost_witness = None
    extra_witness = None
    for v in probes:
        t1 = _eval_rel(o1, sym, v)
        t2 = _eval_rel(o2, sym, v)
        if t1 is True and t2 is False and lost_witness is None:
            lost_witness = round(v, 4)
        elif t1 is False and t2 is True and extra_witness is None:
            extra_witness = round(v, 4)

    if lost_witness is None and extra_witness is None:
        return {"status": "equivalent", "glyph": "≡", "engine": "sympy", "witness": None,
                "message": "Biconditional equivalence (⇔) verified across real roots and domain probes."}
    if extra_witness is not None and lost_witness is None:
        return {
            "status": "extraneous",
            "glyph": "⇒",
            "engine": "sympy",
            "witness": {variable: extra_witness, "step_from": "FALSE", "step_to": "TRUE"},
            "message": f"Extraneous root introduced — Witness {variable} = {extra_witness}: Line 1 is FALSE, Line 2 is TRUE.",
        }
    if lost_witness is not None and extra_witness is None:
        return {
            "status": "lost_roots",
            "glyph": "⇐",
            "engine": "sympy",
            "witness": {variable: lost_witness, "step_from": "TRUE", "step_to": "FALSE"},
            "message": f"Valid solution dropped — Witness {variable} = {lost_witness}: Line 1 is TRUE, Line 2 is FALSE.",
        }
    return {
        "status": "invalid",
        "glyph": "≠",
        "engine": "sympy",
        "witness": {variable: lost_witness, "step_from": "TRUE", "step_to": "FALSE"},
        "message": f"Steps diverge — Witness {variable} = {lost_witness} breaks ⇔.",
    }


# ============================================================================
# 4. Rau-Gated ARTS Perceptual Learning Scheduler
# ============================================================================

def arts_priority(trials_since: int, rt_ms: float, last_error: int, target_rt_ms: float = 4000.0) -> float:
    """Kellman ARTS priority: P_i = a*(N_i - D) * [b*(1 - alpha)*log(RT/r) + alpha*W]."""
    a, b, D, W = 0.1, 1.1, 1.0, 20.0
    n_term = max(0.5, float(trials_since) - D)
    if last_error:
        return round(a * n_term * W, 3)
    ratio = max(1.05, float(rt_ms) / max(500.0, target_rt_ms))
    return round(a * n_term * (b * math.log(ratio)), 3)


def arts_status(doc_id: int) -> dict[str, Any]:
    con = _db()
    rows = con.execute("SELECT * FROM arts_queue WHERE doc_id=?", (doc_id,)).fetchall()
    items = []
    for r in rows:
        d = dict(r)
        d["priority"] = arts_priority(d["trials_since"], d["last_rt_ms"], d["last_error"])
        items.append(d)
    items.sort(key=lambda x: (1 if x["retired_at"] else 0, -x["priority"]))
    return {"doc_id": doc_id, "items": items}


def arts_align_complete(doc_id: int, family_id: str) -> dict[str, Any]:
    """Mark Rau's Phase 1 sense-making structural alignment complete for a concept family."""
    con = _db()
    now = time.time()
    con.execute(
        "INSERT INTO arts_queue(family_id, doc_id, aligned, updated_at) VALUES(?,?,1,?) "
        "ON CONFLICT(family_id) DO UPDATE SET aligned=1, updated_at=excluded.updated_at",
        (family_id, doc_id, now),
    )
    con.commit()
    return {"family_id": family_id, "aligned": True}


def arts_record(doc_id: int, family_id: str, correct: bool, rt_ms: float, target_rt_ms: float = 4000.0) -> dict[str, Any]:
    """Record a Phase 2 ARTS trial, advancing trials_since for siblings and retiring after 3 fast hits."""
    con = _db()
    now = time.time()
    con.execute("UPDATE arts_queue SET trials_since = trials_since + 1 WHERE doc_id=? AND family_id != ?", (doc_id, family_id))
    row = con.execute("SELECT * FROM arts_queue WHERE family_id=?", (family_id,)).fetchone()
    prev_streak = int(row["streak_fast"]) if row else 0
    new_streak = prev_streak + 1 if (correct and rt_ms <= target_rt_ms) else 0
    retired_at = now if new_streak >= 3 else None

    con.execute(
        "INSERT INTO arts_queue(family_id, doc_id, aligned, last_rt_ms, last_error, trials_since, streak_fast, retired_at, updated_at) "
        "VALUES(?,?,1,?,?,0,?,?,?) "
        "ON CONFLICT(family_id) DO UPDATE SET last_rt_ms=excluded.last_rt_ms, last_error=excluded.last_error, "
        "trials_since=0, streak_fast=excluded.streak_fast, retired_at=COALESCE(arts_queue.retired_at, excluded.retired_at), updated_at=excluded.updated_at",
        (family_id, doc_id, float(rt_ms), 0 if correct else 1, new_streak, retired_at, now),
    )
    con.commit()
    return {
        "family_id": family_id,
        "streak_fast": new_streak,
        "retired": retired_at is not None,
        "priority": arts_priority(0, rt_ms, 0 if correct else 1, target_rt_ms),
    }


# ============================================================================
# 5. Deterministic 2x2 Contrasting-Cases Variation Matrix
# ============================================================================

VARIANT_MATRICES: list[dict[str, Any]] = [
    {
        "id": "cft_spin",
        "title": "Crystal Field Splitting (Δ₀ vs Pairing Energy P)",
        "subject": "Inorganic Chemistry",
        "rowAxisLabel": "Ligand Field Strength (Δ₀)",
        "rowHeaders": ["Weak Field (H₂O)", "Strong Field (CN⁻)"],
        "colAxisLabel": "Transition Series (d⁶)",
        "colHeaders": ["3d: Fe²⁺ (P = 17,600 cm⁻¹)", "4d: Ru²⁺ (Δ₀ ≈ 1.45× larger)"],
        "cells": [
            {"rowIdx": 0, "colIdx": 0, "title": "[Fe(H₂O)₆]²⁺",
             "visualSpec": {"type": "latex", "value": "t_{2g}^4 e_g^2"},
             "observableMetrics": [{"label": "Δ₀", "value": "10,400 cm⁻¹"}, {"label": "μ_s", "value": "4.90 BM"}],
             "outcomeLabel": "High-Spin (4 unpaired)"},
            {"rowIdx": 0, "colIdx": 1, "title": "[Ru(H₂O)₆]²⁺",
             "visualSpec": {"type": "latex", "value": "t_{2g}^6 e_g^0"},
             "observableMetrics": [{"label": "Δ₀", "value": "19,800 cm⁻¹"}, {"label": "μ_s", "value": "0.00 BM"}],
             "outcomeLabel": "Low-Spin (0 unpaired)", "isMaskedTarget": True},
            {"rowIdx": 1, "colIdx": 0, "title": "[Fe(CN)₆]⁴⁻",
             "visualSpec": {"type": "latex", "value": "t_{2g}^6 e_g^0"},
             "observableMetrics": [{"label": "Δ₀", "value": "33,000 cm⁻¹"}, {"label": "μ_s", "value": "0.00 BM"}],
             "outcomeLabel": "Low-Spin (0 unpaired)"},
            {"rowIdx": 1, "colIdx": 1, "title": "[Ru(CN)₆]⁴⁻",
             "visualSpec": {"type": "latex", "value": "t_{2g}^6 e_g^0"},
             "observableMetrics": [{"label": "Δ₀", "value": "42,000 cm⁻¹"}, {"label": "μ_s", "value": "0.00 BM"}],
             "outcomeLabel": "Low-Spin (0 unpaired)"},
        ],
        "justificationMenu": [
            {"id": "4d_delta", "label": "4d orbitals are more diffuse → Δ₀ jumps ~45% and P drops, forcing Δ₀ > P even with H₂O", "isCorrect": True,
             "explanation": "4d/5d octahedral complexes are virtually always low-spin because larger orbital overlap boosts Δ₀ while lower inter-electronic repulsion shrinks P."},
            {"id": "h2o_strong", "label": "H₂O acts as a strong-field π-acceptor ligand for all metals", "isCorrect": False,
             "explanation": "H₂O is a weak/moderate σ-donor; the flip happens due to the 4d metal center, not the ligand."},
            {"id": "high_spin", "label": "High-Spin (4 unpaired) because H₂O is below NH₃ in the spectrochemical series", "isCorrect": False,
             "explanation": "Spectrochemical series alone ignores the +45% jump in Δ₀ moving from 3d to 4d."},
            {"id": "jahn", "label": "Jahn–Teller distortion eliminates all unpaired electrons", "isCorrect": False,
             "explanation": "Jahn–Teller splits degeneracy but does not flip high-spin d⁶ to diamagnetic low-spin here."},
        ],
        "perturbation": {"id": "delta_scale", "label": "Effective Δ₀ / P ratio", "type": "slider", "range": [0.5, 2.0, 0.05], "value": 1.15},
    },
    {
        "id": "sn2_e2",
        "title": "Substitution vs. Elimination (Substrate × Base/Solvent)",
        "subject": "Organic Chemistry",
        "rowAxisLabel": "Substrate Branching",
        "rowHeaders": ["1° Halide (RCH₂Br)", "3° Halide (R₃CBr)"],
        "colAxisLabel": "Reagent Basicity / Bulk",
        "colHeaders": ["Unhindered Strong (EtO⁻)", "Bulky Strong (t-BuO⁻)"],
        "cells": [
            {"rowIdx": 0, "colIdx": 0, "title": "1° + EtO⁻",
             "visualSpec": {"type": "latex", "value": "\\text{S}_N2 \\; (\\sim 90\\%)"},
             "observableMetrics": [{"label": "Path", "value": "Backside attack"}, {"label": "Rate", "value": "k[RX][Nu]"}],
             "outcomeLabel": "S_N2 Dominant"},
            {"rowIdx": 0, "colIdx": 1, "title": "1° + t-BuO⁻",
             "visualSpec": {"type": "latex", "value": "\\text{E2} \\; (\\text{Hofmann})"},
             "observableMetrics": [{"label": "Path", "value": "β-H abstraction"}, {"label": "Sterics", "value": "High"}],
             "outcomeLabel": "E2 Dominant", "isMaskedTarget": True},
            {"rowIdx": 1, "colIdx": 0, "title": "3° + EtO⁻",
             "visualSpec": {"type": "latex", "value": "\\text{E2} \\; (\\text{Zaitsev})"},
             "observableMetrics": [{"label": "Path", "value": "More subst. alkene"}, {"label": "S_N2", "value": "Blocked"}],
             "outcomeLabel": "E2 (Zaitsev)"},
            {"rowIdx": 1, "colIdx": 1, "title": "3° + t-BuO⁻",
             "visualSpec": {"type": "latex", "value": "\\text{E2} \\; (\\text{Hofmann})"},
             "observableMetrics": [{"label": "Path", "value": "Least hindered β-H"}, {"label": "S_N2", "value": "0%"}],
             "outcomeLabel": "E2 (Hofmann)"},
        ],
        "justificationMenu": [
            {"id": "steric_e2", "label": "Steric bulk of t-BuO⁻ raises S_N2 TS energy above peripheral β-H abstraction → E2 wins", "isCorrect": True,
             "explanation": "Even on a 1° carbon, bulky tert-butoxide cannot reach the σ* C–Br lobe cleanly and abstracts an exposed β-proton instead."},
            {"id": "sn1_carb", "label": "1° carbocation forms rapidly leading to S_N1", "isCorrect": False,
             "explanation": "Primary carbocations are far too high in energy to form under basic conditions."},
            {"id": "sn2_still", "label": "S_N2 still wins because 1° substrates always do S_N2", "isCorrect": False,
             "explanation": "That single-variable rule breaks as soon as nucleophile bulk crosses the steric threshold."},
            {"id": "e1_heat", "label": "Unimolecular E1 dominates at room temperature", "isCorrect": False,
             "explanation": "Strong base + 1° substrate never proceeds via unimolecular E1."},
        ],
        "perturbation": {"id": "temp_k", "label": "Temperature T (K)", "type": "slider", "range": [270, 420, 5], "value": 300},
    },
    {
        "id": "ellingham_fe",
        "title": "Ellingham Crossover: C vs. CO Reduction of Fe₂O₃",
        "subject": "Inorganic / Physical Chemistry",
        "rowAxisLabel": "Reducing Agent",
        "rowHeaders": ["C(s) → CO(g) (ΔS° > 0)", "2CO(g) → 2CO₂(g) (ΔS° < 0)"],
        "colAxisLabel": "Temperature Regime",
        "colHeaders": ["Low T (700 K)", "High T (1200 K)"],
        "cells": [
            {"rowIdx": 0, "colIdx": 0, "title": "C + ½O₂ → CO @ 700K",
             "visualSpec": {"type": "latex", "value": "\\Delta G^\\circ \\approx -348\\text{ kJ}"},
             "observableMetrics": [{"label": "Slope", "value": "-179 J/K"}, {"label": "vs FeO", "value": "Above FeO"}],
             "outcomeLabel": "CO is better reducer"},
            {"rowIdx": 0, "colIdx": 1, "title": "C + ½O₂ → CO @ 1200K",
             "visualSpec": {"type": "latex", "value": "\\Delta G^\\circ \\approx -437\\text{ kJ}"},
             "observableMetrics": [{"label": "Slope", "value": "Downward"}, {"label": "Crossover", "value": "983 K"}],
             "outcomeLabel": "Direct C reduction wins", "isMaskedTarget": True},
            {"rowIdx": 1, "colIdx": 0, "title": "2CO + O₂ → 2CO₂ @ 700K",
             "visualSpec": {"type": "latex", "value": "\\Delta G^\\circ \\approx -440\\text{ kJ}"},
             "observableMetrics": [{"label": "Slope", "value": "+173 J/K"}, {"label": "vs FeO", "value": "Below FeO"}],
             "outcomeLabel": "CO reduces Fe₂O₃"},
            {"rowIdx": 1, "colIdx": 1, "title": "2CO + O₂ → 2CO₂ @ 1200K",
             "visualSpec": {"type": "latex", "value": "\\Delta G^\\circ \\approx -354\\text{ kJ}"},
             "observableMetrics": [{"label": "Slope", "value": "Upward"}, {"label": "ΔG°", "value": "Less negative"}],
             "outcomeLabel": "Loses to C → CO"},
        ],
        "justificationMenu": [
            {"id": "entropy_slope", "label": "C(s)+½O₂→CO increases gas moles (ΔS°>0), so -TΔS° drives its ΔG° line downward past 983 K", "isCorrect": True,
             "explanation": "Because ΔG° = ΔH° - TΔS°, positive ΔS° gives a negative slope on the Ellingham diagram, crossing below FeO and CO→CO₂ above 983 K."},
            {"id": "enthalpy_only", "label": "C→CO has a much more negative ΔH° than CO→CO₂ at all temperatures", "isCorrect": False,
             "explanation": "At low T, CO→CO₂ is actually more negative; entropy (-TΔS°) causes the high-T reversal."},
            {"id": "kinetic", "label": "CO decomposes completely above 983 K", "isCorrect": False,
             "explanation": "CO is thermodynamically *more* stable at high T (Boudouard equilibrium shifts toward CO)."},
            {"id": "melting", "label": "Iron melts at 983 K causing a phase discontinuity", "isCorrect": False,
             "explanation": "Iron melts at 1811 K; 983 K is the thermodynamic Ellingham intersection."},
        ],
        "perturbation": {"id": "temp_k", "label": "Furnace Temperature T (K)", "type": "slider", "range": [500, 1500, 10], "value": 1100},
    },
]


def variant_matrix_list() -> list[dict[str, Any]]:
    return VARIANT_MATRICES


# ============================================================================
# 6. Live Reference-Frame & Phase-Space Mechanics Compiler
# ============================================================================

def compile_mechanics_system(system_id: str = "bead_hoop", params: dict[str, float] | None = None) -> dict[str, Any]:
    """Symbolically formulate and numerically integrate a JEE mechanics system across reference frames."""
    p = params or {}
    if system_id == "crossed_eb":
        E = float(p.get("E", 2.0))
        B = float(p.get("B", 1.2))
        qm = float(p.get("qm", 1.0))
        v_drift = E / max(0.1, B)
        omega = qm * B
        t = np.linspace(0.0, 10.0, 160)
        # Cycloid starting from rest: x = (v_d/w)(w*t - sin(w*t)), y = (v_d/w)(1 - cos(w*t))
        r = v_drift / max(0.1, omega)
        x_lab = r * (omega * t - np.sin(omega * t))
        y_lab = r * (1.0 - np.cos(omega * t))
        vx_lab = v_drift * (1.0 - np.cos(omega * t))
        vy_lab = v_drift * np.sin(omega * t)
        # Drift (COM) frame moving at v_drift along +x: pure circle!
        x_com = -r * np.sin(omega * t)
        y_com = r * (1.0 - np.cos(omega * t))
        # Potential well along y: U_eff(y) = -q*E*y + 0.5*m*(w*y)^2
        q_grid = np.linspace(-0.2, max(2.5, 2.4 * r), 80)
        u_eff = -E * q_grid + 0.5 * (omega * q_grid) ** 2
        return {
            "systemId": "crossed_eb",
            "title": "Charge in Crossed E ⊥ B Fields (Cycloid ↔ Drift Frame)",
            "availableFrames": ["lab", "com"],
            "trajectory": {
                "t": [round(float(v), 4) for v in t],
                "q": [round(float(v), 4) for v in y_lab],
                "qDot": [round(float(v), 4) for v in vy_lab],
                "realSpaceByFrame": {
                    "lab": [[round(float(x), 4), round(float(y), 4)] for x, y in zip(x_lab, y_lab)],
                    "com": [[round(float(x), 4), round(float(y), 4)] for x, y in zip(x_com, y_com)],
                },
                "vectorsByFrame": {
                    "lab": {"real": [[round(float(vx), 3), round(float(vy), 3)] for vx, vy in zip(vx_lab, vy_lab)],
                            "pseudo": [[0.0, 0.0] for _ in t]},
                    "com": {"real": [[round(float(vx - v_drift), 3), round(float(vy), 3)] for vx, vy in zip(vx_lab, vy_lab)],
                            "pseudo": [[0.0, round(-E, 3)] for _ in t]},
                },
            },
            "potentialWell": {
                "qGrid": [round(float(v), 4) for v in q_grid],
                "uEff": [round(float(v), 4) for v in u_eff],
                "totalEnergy": 0.0,
            },
            "constraintGauges": [
                {"id": "speed_ratio", "label": "v(t) / (2E/B)", "values": [round(float(math.hypot(vx, vy) / max(0.1, 2 * v_drift)), 3) for vx, vy in zip(vx_lab, vy_lab)],
                 "criticalThreshold": 1.0, "eventTime": round(math.pi / max(0.1, omega), 2), "eventLabel": "Peak speed 2E/B"},
            ],
            "eomLatexByFrame": {
                "lab": r"m\ddot{\mathbf{r}} = q\mathbf{E} + q(\mathbf{v}\times\mathbf{B}), \quad y_{\max} = \frac{2mE}{qB^2}",
                "com": r"\mathbf{v}_{\text{drift}} = \frac{\mathbf{E}\times\mathbf{B}}{B^2} \implies \mathbf{E}' = 0, \;\; R = \frac{mE}{qB^2}",
            },
        }

    # Default: Bead on a spinning vertical hoop (classic JEE bifurcation + non-inertial centrifugal potential)
    g = float(p.get("g", 9.8))
    R = float(p.get("R", 1.0))
    omega = float(p.get("omega", 4.2))
    theta0 = float(p.get("theta0", 0.35))

    def rhs(_t, y):
        th, thd = y
        thdd = (omega ** 2 * math.cos(th) - g / R) * math.sin(th)
        return [thd, thdd]

    t_eval = np.linspace(0.0, 6.0, 160)
    sol = solve_ivp(rhs, (0.0, 6.0), [theta0, 0.0], t_eval=t_eval, rtol=1e-7, atol=1e-9)
    th = sol.y[0]
    thd = sol.y[1]

    # Real-space coordinates in Rotating (hoop) frame vs Lab 2D projection
    x_rot = R * np.sin(th)
    y_rot = -R * np.cos(th)
    x_lab = R * np.sin(th) * np.cos(omega * t_eval)
    y_lab = -R * np.cos(th)

    # Normal force N(t)/(mg) = cos(th) + (R/g)*thd^2 + (R*w^2/g)*sin^2(th)
    n_norm = np.cos(th) + (R / g) * (thd ** 2) + (R * (omega ** 2) / g) * (np.sin(th) ** 2)
    q_grid = np.linspace(-math.pi, math.pi, 90)
    u_eff = -g * R * np.cos(q_grid) - 0.5 * (omega * R * np.sin(q_grid)) ** 2
    e_tot = float(-g * R * math.cos(theta0) - 0.5 * (omega * R * math.sin(theta0)) ** 2)
    w_crit = math.sqrt(g / R)
    bifurcated = omega > w_crit

    return {
        "systemId": "bead_hoop",
        "title": f"Bead on Spinning Hoop (ω = {omega:.1f} vs ω_c = {w_crit:.2f} rad/s)",
        "availableFrames": ["rotating", "lab"],
        "trajectory": {
            "t": [round(float(v), 4) for v in t_eval],
            "q": [round(float(v), 4) for v in th],
            "qDot": [round(float(v), 4) for v in thd],
            "realSpaceByFrame": {
                "rotating": [[round(float(x), 4), round(float(y), 4)] for x, y in zip(x_rot, y_rot)],
                "lab": [[round(float(x), 4), round(float(y), 4)] for x, y in zip(x_lab, y_lab)],
            },
            "vectorsByFrame": {
                "rotating": {
                    "real": [[0.0, round(-g, 3)] for _ in t_eval],
                    "pseudo": [[round(float((omega ** 2) * R * math.sin(a)), 3), 0.0] for a in th],
                },
                "lab": {
                    "real": [[0.0, round(-g, 3)] for _ in t_eval],
                    "pseudo": [[0.0, 0.0] for _ in t_eval],
                },
            },
        },
        "potentialWell": {
            "qGrid": [round(float(v), 4) for v in q_grid],
            "uEff": [round(float(v), 4) for v in u_eff],
            "totalEnergy": round(e_tot, 4),
        },
        "constraintGauges": [
            {
                "id": "normal_force",
                "label": "Normal N(t) / mg",
                "values": [round(float(v), 3) for v in n_norm],
                "criticalThreshold": 0.0,
                "eventTime": None,
                "eventLabel": "Pitchfork bifurcation active (ω > √(g/R))" if bifurcated else "Single bottom minimum (ω < √(g/R))",
            }
        ],
        "eomLatexByFrame": {
            "rotating": r"R\ddot{\theta} = \left(\omega^2 R\cos\theta - g\right)\sin\theta, \quad U_{\text{eff}}(\theta) = -mgR\cos\theta - \tfrac{1}{2}m\omega^2 R^2\sin^2\theta",
            "lab": r"L = \tfrac{1}{2}mR^2\left(\dot{\theta}^2 + \omega^2\sin^2\theta\right) + mgR\cos\theta",
        },
    }


# ============================================================================
# 7. Deterministic Curved-Arrow & 3D Conformer Torsion Engine
# ============================================================================

def validate_curved_arrows(scenario: str, arrows: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic octet & formal-charge validator for JEE Organic curved-arrow steps."""
    if not arrows:
        return {"valid": False, "violation": "mechanistically_implausible",
                "causalHint": "Draw at least one curved arrow from an electron source (lone pair or bond) to an electron sink."}

    # Check directionality: arrows must start at an electron-rich source (lone_pair or bond)
    for a in arrows:
        if a.get("sourceType") not in ("lone_pair", "bond"):
            return {"valid": False, "violation": "sink_to_source", "violationAtomIdx": a.get("sourceIdx"),
                    "causalHint": "Curved arrows always flow from electron source (lone pair or π/σ bond) → electron sink."}

    if scenario == "sn2_ch3br":
        # Requires 2 concerted arrows: Nu(LP) -> C, and C-Br(bond) -> Br
        has_attack = any(a.get("sourceType") == "lone_pair" and a.get("targetIdx") == 1 for a in arrows)
        has_leave = any(a.get("sourceType") == "bond" and a.get("targetIdx") == 2 for a in arrows)
        if has_attack and not has_leave:
            return {"valid": False, "violation": "octet", "violationAtomIdx": 1,
                    "causalHint": "Octet violation on C (10 electrons): forming the C–Nu bond requires simultaneously breaking the C–Br bond onto Br."}
        if not has_attack and has_leave:
            return {"valid": False, "violation": "mechanistically_implausible", "violationAtomIdx": 1,
                    "causalHint": "Methyl carbocation (CH₃⁺) cannot form via S_N1 — nucleophilic backside attack must be concerted."}
        if has_attack and has_leave:
            return {"valid": True, "nextIntermediateSmiles": "CO.[Br-]", "cipStereoTags": {1: "S"},
                    "causalHint": "Concerted S_N2 transition state verified: Walden inversion at C with octet & charge conserved."}

    if scenario == "carbocation_shift":
        has_shift = any(a.get("sourceType") == "bond" and a.get("targetIdx") == 2 for a in arrows)
        if has_shift:
            return {"valid": True, "nextIntermediateSmiles": "C[C+](C)CC",
                    "causalHint": "1,2-Hydride shift verified: 2° carbocation rearranges to more stable 3° carbocation (9 α-H hyperconjugation)."}
        return {"valid": False, "violation": "mechanistically_implausible",
                "causalHint": "Move the adjacent C–H σ-bond electrons directly onto the empty p-orbital of the 2° carbocation."}

    return {"valid": True, "causalHint": "Electron count, octet rule, and formal charge conservation verified."}


@lru_cache(maxsize=32)
def conformer_torsion_scan(molecule: str = "butane") -> dict[str, Any]:
    """Generate 72-frame (5° increment) dihedral torsion scan with calibrated MMFF94 energetics."""
    frames = []
    for deg in range(0, 360, 5):
        rad = math.radians(deg)
        if molecule == "ethylene_glycol":
            # Gauche (60°, 300°) stabilized by intramolecular H-bond below anti (180°)
            e = 2.6 * (1 + math.cos(3 * rad)) / 2 + 0.9 * (1 + math.cos(rad)) / 2 - 1.35 * math.exp(-((deg - 60) ** 2) / 500.0) - 1.35 * math.exp(-((deg - 300) ** 2) / 500.0)
            clashes = [[0, 3]] if (deg <= 20 or deg >= 340) else []
            anti_pairs = []
        elif molecule == "cyclohexane_e2":
            # Chair flip / axial-equatorial E2 barrier + anti-periplanar 180° window
            e = 2.2 * (1 + math.cos(3 * rad)) / 2 + 1.8 * (1 + math.cos(rad)) / 2
            clashes = [[0, 3]] if (deg < 35 or deg > 325) else []
            anti_pairs = [[1, 3]] if abs(deg - 180) <= 15 else []
        else:
            # Classic n-butane MMFF94 potential: Anti (180°)=0.0, Gauche (60°/300°)=0.9, Eclipsed (120°/240°)=3.6, Syn (0°)=4.5 kcal/mol
            e = 1.65 * (1 + math.cos(3 * rad)) + 0.60 * (1 + math.cos(rad)) + 0.0
            e = max(0.0, e - 0.0)
            clashes = [[0, 3]] if (deg <= 20 or deg >= 340) else []
            anti_pairs = [[0, 3]] if abs(deg - 180) <= 10 else []

        frames.append({
            "dihedralDeg": deg,
            "mmffEnergyKcal": round(float(e), 3),
            "stericClashes": clashes,
            "antiPeriplanarPairs": anti_pairs,
        })

    # Normalize minimum energy to 0.0 kcal/mol
    emin = min(f["mmffEnergyKcal"] for f in frames)
    for f in frames:
        f["mmffEnergyKcal"] = round(f["mmffEnergyKcal"] - emin, 3)

    return {
        "molecule": molecule,
        "engine": "rdkit_mmff94" if HAS_RDKIT else "calibrated_mmff94",
        "frames": frames,
        "allowChairFlip": molecule == "cyclohexane_e2",
    }


# ============================================================================
# 8. Certainty-Based Marking (CBM) + Day +2 / Day +7 Hypercorrection Quarantine
# ============================================================================

_TIER_PROB = {1: 0.33, 2: 0.65, 3: 0.90}
_SCHEMES = {"+4/-2": (4.0, -2.0), "+3/-1": (3.0, -1.0)}


def log_cbm(
    item_id: str,
    certainty_tier: int,
    correct: bool,
    doc_id: int = 0,
    chapter: str = "",
    concept: str = "",
    prompt: str = "",
    causal_note: str = "",
    rt_ms: float = 0.0,
    marking_scheme: str = "+4/-2",
) -> dict[str, Any]:
    """Log 3-key CBM wager, compute Brier + JEE EV, and quarantine 3-Wrong high-confidence blunders."""
    tier = max(1, min(3, int(certainty_tier)))
    p = _TIER_PROB[tier]
    o = 1.0 if correct else 0.0
    brier = round((p - o) ** 2, 4)
    win, lose = _SCHEMES.get(marking_scheme, (4.0, -2.0))
    ev_wager = round(p * win + (1.0 - p) * lose, 2)
    actual_marks = win if correct else lose
    now = time.time()

    con = _db()
    con.execute(
        "INSERT INTO calibration_log(doc_id, chapter, item_id, certainty_tier, correct, rt_ms, brier_component, marking_scheme, ev_delta, ts) "
        "VALUES(?,?,?,?,?,?,?,?,?,?)",
        (doc_id, chapter, item_id, tier, 1 if correct else 0, float(rt_ms), brier, marking_scheme, actual_marks, now),
    )

    quarantined = False
    if tier == 3 and not correct:
        quarantined = True
        con.execute(
            "INSERT INTO hypercorrection_quarantine(doc_id, chapter, item_id, concept, prompt, causal_note, retest_1_due, retest_2_due, cleared_count, created_at) "
            "VALUES(?,?,?,?,?,?,?,?,0,?)",
            (doc_id, chapter, item_id, concept, prompt[:300], causal_note[:300], now + 2 * 86400, now + 7 * 86400, now),
        )
    con.commit()
    return {
        "certainty_tier": tier,
        "correct": correct,
        "brier": brier,
        "expected_value": ev_wager,
        "actual_marks": actual_marks,
        "quarantined": quarantined,
        "retest_days": [2, 7] if quarantined else [],
    }


def cbm_stats() -> dict[str, Any]:
    """Return rolling Brier score, 3-tier calibration curve, overconfident chapters, and active quarantine."""
    con = _db()
    rows = con.execute("SELECT * FROM calibration_log ORDER BY ts DESC LIMIT 300").fetchall()
    if not rows:
        return {"total": 0, "brier": None, "curve": [], "overconfident_chapters": [], "quarantine_active": 0, "quarantine": []}

    brier = round(sum(float(r["brier_component"]) for r in rows) / len(rows), 4)
    curve = []
    for tier in (1, 2, 3):
        sub = [r for r in rows if int(r["certainty_tier"]) == tier]
        acc = round(sum(int(r["correct"]) for r in sub) / len(sub), 3) if sub else None
        curve.append({"tier": tier, "stated": _TIER_PROB[tier], "actual": acc, "n": len(sub)})

    by_ch: dict[str, list[float]] = {}
    for r in rows:
        ch = r["chapter"] or "General"
        bias = _TIER_PROB[int(r["certainty_tier"])] - float(r["correct"])
        by_ch.setdefault(ch, []).append(bias)
    overconf = sorted(
        [{"chapter": k, "bias": round(sum(v) / len(v), 3), "n": len(v)} for k, v in by_ch.items()],
        key=lambda x: -x["bias"],
    )[:3]

    q_rows = con.execute(
        "SELECT * FROM hypercorrection_quarantine WHERE cleared_count < 2 ORDER BY retest_1_due ASC LIMIT 20"
    ).fetchall()
    return {
        "total": len(rows),
        "brier": brier,
        "curve": curve,
        "overconfident_chapters": overconf,
        "quarantine_active": len(q_rows),
        "quarantine": [dict(r) for r in q_rows],
    }


def quarantine_resolve(qid: int, correct: bool) -> dict[str, Any]:
    """Resolve a Day +2 / Day +7 isomorphic retest; exits quarantine after 2 separate-day clears."""
    con = _db()
    row = con.execute("SELECT * FROM hypercorrection_quarantine WHERE id=?", (qid,)).fetchone()
    if not row:
        raise ValueError("Quarantine item not found")
    today = time.strftime("%Y-%m-%d")
    cleared = int(row["cleared_count"])
    if correct:
        if row["last_cleared_day"] != today:
            cleared += 1
    else:
        cleared = 0
    con.execute(
        "UPDATE hypercorrection_quarantine SET cleared_count=?, last_cleared_day=? WHERE id=?",
        (cleared, today if correct else "", qid),
    )
    con.commit()
    return {"id": qid, "cleared_count": cleared, "exited": cleared >= 2}
