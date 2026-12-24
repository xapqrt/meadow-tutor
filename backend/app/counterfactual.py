"""Compile Your Wrong Equation — Counterfactual Physics & Math Sandbox.

Instead of just saying "wrong", Meadow Tutor compiles the student's candidate equation alongside the true law
via SymPy, evaluates both trajectories/curves safely, detects physical violations (energy blow-up, sign flip,
missing damping, wrong asymptote), and returns synchronized data for live side-by-side simulation.
"""
from __future__ import annotations

from functools import lru_cache
import math
from typing import Any

import sympy as sp

from . import verify

PRESETS: list[dict[str, Any]] = [
    {
        "id": "incline-friction",
        "title": "Block on Rough Incline",
        "subject": "Physics",
        "variable": "t",
        "domain": [0.0, 4.0],
        "prompt": "Displacement s(t) down a 30° rough incline (g=10, μ=0.2, starts from rest):",
        "true_expr": "0.5 * (10*sin(pi/6) - 0.2*10*cos(pi/6)) * t^2",
        "starter_wrong": "0.5 * 10*sin(pi/6) * t^2",
        "unit_x": "s",
        "unit_y": "m",
        "scene": "incline",
        "hint": "Did you subtract kinetic friction μg cos(θ) from g sin(θ)?",
    },
    {
        "id": "projectile-y",
        "title": "Projectile Trajectory y(x)",
        "subject": "Physics",
        "variable": "x",
        "domain": [0.0, 20.0],
        "prompt": "Height y(x) for u = 20 m/s at 45° (g = 10 m/s²):",
        "true_expr": "x - (10 * x^2) / (2 * 20^2 * (cos(pi/4))^2)",
        "starter_wrong": "x - (10 * x^2) / (2 * 20^2)",
        "unit_x": "m",
        "unit_y": "m",
        "scene": "projectile",
        "hint": "Remember the cos²(θ) in the denominator of the trajectory equation!",
    },
    {
        "id": "shm-oscillator",
        "title": "Damped vs Undamped Oscillator",
        "subject": "Physics",
        "variable": "t",
        "domain": [0.0, 10.0],
        "prompt": "Position x(t) of a lightly damped spring (ω=2, γ=0.25):",
        "true_expr": "exp(-0.25*t) * cos(2*t)",
        "starter_wrong": "exp(0.25*t) * cos(2*t)",
        "unit_x": "s",
        "unit_y": "m",
        "scene": "oscillator",
        "hint": "Flipping the sign of the exponent turns damping into an infinite-energy explosion!",
    },
    {
        "id": "inverse-square",
        "title": "Electric Field Falloff E(r)",
        "subject": "Physics",
        "variable": "r",
        "domain": [0.5, 6.0],
        "prompt": "Normalized electric field E(r) of a point charge (kQ = 10):",
        "true_expr": "10 / r^2",
        "starter_wrong": "10 / r",
        "unit_x": "m",
        "unit_y": "N/C",
        "scene": "field",
        "hint": "Potential falls as 1/r, but field falls as 1/r² — tripling distance drops E by 9×, not 3×.",
    },
    {
        "id": "rc-charge",
        "title": "RC Circuit Charging q(t)",
        "subject": "Physics",
        "variable": "t",
        "domain": [0.0, 6.0],
        "prompt": "Charge q(t) on a capacitor (Q_max = 10, RC = 1 s):",
        "true_expr": "10 * (1 - exp(-t))",
        "starter_wrong": "10 * exp(-t)",
        "unit_x": "s",
        "unit_y": "μC",
        "scene": "curve",
        "hint": "10·e^(-t) is discharging from full charge — charging starts at 0 and saturates at Q_max.",
    },
]


def _safe_eval_series(expr_str: str, var_name: str, xs: list[float]) -> tuple[sp.Expr, list[float | None]]:
    expr = verify._parse(expr_str)
    sym = verify._NAMES.get(var_name) or sp.Symbol(var_name)
    free = expr.free_symbols - {sym}
    if free:
        raise ValueError(f"Unknown free symbol(s): {', '.join(sorted(str(s) for s in free))}")
    fn = sp.lambdify(sym, expr, modules=["math"])
    ys: list[float | None] = []
    for x in xs:
        try:
            v = fn(x)
            if isinstance(v, complex):
                ys.append(None)
            elif not math.isfinite(float(v)):
                ys.append(None)
            else:
                # Clamp extreme blowups for clean canvas plotting while preserving violation detection
                ys.append(round(max(-1e5, min(1e5, float(v))), 5))
        except Exception:
            ys.append(None)
    return expr, ys


def _diagnose(xs: list[float], y_true: list[float | None], y_user: list[float | None]) -> list[dict[str, str]]:
    """Detect concrete physical/mathematical violations between the user's universe and reality."""
    violations: list[dict[str, str]] = []
    dropped = sum(1 for t, u in zip(y_true, y_user) if t is not None and u is None)
    pairs = [(x, t, u) for x, t, u in zip(xs, y_true, y_user) if t is not None and u is not None]
    if not pairs:
        return [{"kind": "domain", "title": "Undefined in domain", "detail": "Your equation produced NaN/complex values across the test range."}]
    if dropped > 2:
        violations.append({
            "kind": "domain",
            "title": "Leaves real physical domain",
            "detail": f"Your equation became complex or undefined at {dropped} of {len(xs)} points where reality is real and finite (e.g. negative root or division by zero).",
        })

    max_err = max(abs(t - u) for _, t, u in pairs)
    max_true = max(abs(t) for _, t, _ in pairs) or 1.0
    max_user = max(abs(u) for _, _, u in pairs) or 1.0

    if max_err <= max(1e-4, 1e-3 * max_true) and not violations:
        return []

    # 1. Energy / amplitude blow-up
    if max_user > max_true * 2.5 and abs(pairs[-1][2]) > abs(pairs[0][2]) * 1.5 and abs(pairs[-1][1]) <= abs(pairs[0][1]) * 1.2:
        violations.append({
            "kind": "blowup",
            "title": "Runaway energy / divergence",
            "detail": f"Your universe explodes to {pairs[-1][2]:.2g} while reality stays bounded near {pairs[-1][1]:.2g}. Check signs in exponentials or restoring terms.",
        })

    # 2. Sign inversion / opposite direction
    opp = sum(1 for _, t, u in pairs if abs(t) > 1e-4 and abs(u) > 1e-4 and (t * u < 0))
    if opp >= len(pairs) * 0.6:
        violations.append({
            "kind": "sign",
            "title": "Opposite sign / reversed direction",
            "detail": "Your curve moves in the opposite direction of reality across most of the domain — likely a flipped sign or inverted reference axis.",
        })

    # 3. Initial condition mismatch
    if abs(pairs[0][1] - pairs[0][2]) > max(0.05, 0.1 * max_true):
        violations.append({
            "kind": "boundary",
            "title": f"Wrong starting state at {xs[0]:g}",
            "detail": f"At start, your equation gives {pairs[0][2]:.3g} instead of reality's {pairs[0][1]:.3g}. Check initial / boundary conditions.",
        })

    # 4. Scaling / missing constant factor
    ratios = [u / t for _, t, u in pairs if abs(t) > 1e-3]
    if ratios and len(ratios) >= 5:
        r_min, r_max = min(ratios), max(ratios)
        if r_min > 0 and (r_max - r_min) / max(abs(r_max), 1e-6) < 0.03 and abs(r_min - 1.0) > 0.05:
            violations.append({
                "kind": "scale",
                "title": f"Constant factor off by ×{r_min:.3g}",
                "detail": f"Shape matches reality, but every value is scaled by {r_min:.3g} — check missing 1/2, cos(θ), or mass/inertia factors.",
            })

    # 5. Late-stage drift (missing friction / drag / higher-order term)
    if not violations:
        first_err = abs(pairs[0][1] - pairs[0][2])
        last_err = abs(pairs[-1][1] - pairs[-1][2])
        if last_err > first_err * 3 + 0.05:
            violations.append({
                "kind": "drift",
                "title": "Cumulative drift from reality",
                "detail": f"Starts close, then drifts to error {last_err:.3g} by the end — check missing dissipative terms (friction/drag) or wrong power law.",
            })
        else:
            violations.append({
                "kind": "mismatch",
                "title": f"Max deviation {max_err:.3g}",
                "detail": "Your compiled trajectory diverges from the true physical law. Inspect the overlay to see where they split.",
            })

    return violations


@lru_cache(maxsize=256)
def compile_counterfactual(
    user_expr: str,
    true_expr: str,
    variable: str = "t",
    domain: tuple[float, float] = (0.0, 5.0),
    steps: int = 60,
    scene: str = "curve",
) -> dict[str, Any]:
    """Compile both equations safely with SymPy and return synchronized simulation series + violations."""
    lo, hi = float(domain[0]), float(domain[1])
    if hi <= lo:
        hi = lo + 5.0
    n = max(12, min(120, int(steps)))
    xs = [round(lo + (hi - lo) * i / (n - 1), 5) for i in range(n)]

    try:
        t_parsed, y_true = _safe_eval_series(true_expr, variable, xs)
    except Exception as e:
        raise ValueError(f"Could not parse true equation: {e}")
    try:
        u_parsed, y_user = _safe_eval_series(user_expr, variable, xs)
    except Exception as e:
        raise ValueError(f"Could not parse your equation: {e}")

    exact_match = verify.check(user_expr, true_expr) is True
    violations = [] if exact_match else _diagnose(xs, y_true, y_user)

    diffs = [round(abs(t - u), 5) if (t is not None and u is not None) else None for t, u in zip(y_true, y_user)]
    valid_diffs = [d for d in diffs if d is not None]
    max_diff = max(valid_diffs) if valid_diffs else None

    return {
        "match": exact_match or len(violations) == 0,
        "variable": variable,
        "scene": scene,
        "user_latex": sp.latex(u_parsed),
        "true_latex": sp.latex(t_parsed),
        "xs": xs,
        "y_true": y_true,
        "y_user": y_user,
        "diffs": diffs,
        "max_diff": max_diff,
        "violations": violations,
    }


def list_presets() -> list[dict[str, Any]]:
    return PRESETS
