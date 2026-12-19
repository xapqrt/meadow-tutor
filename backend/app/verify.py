"""SymPy cross-check for answers. Gemini proposes (expr, expected); we compute and compare, never trusting it blindly.

Only a whitelisted maths subset is evaluated, so model-written strings can't run arbitrary code.
"""
from __future__ import annotations

from functools import lru_cache
import re

import sympy as sp
from sympy.parsing.sympy_parser import convert_xor, implicit_multiplication_application, parse_expr, standard_transformations

_TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
_ALLOWED = re.compile(r"^[A-Za-z0-9_+\-*/^().,\s=<>]*$")
_NAMES = {
    "I": sp.I, "i": sp.I, "pi": sp.pi, "E": sp.E, "e": sp.E, "oo": sp.oo,
    "sqrt": sp.sqrt, "sin": sp.sin, "cos": sp.cos, "tan": sp.tan, "cot": sp.cot, "sec": sp.sec, "csc": sp.csc,
    "asin": sp.asin, "acos": sp.acos, "atan": sp.atan, "exp": sp.exp, "log": sp.log, "ln": sp.log,
    "Abs": sp.Abs, "abs": sp.Abs, "re": sp.re, "im": sp.im, "conjugate": sp.conjugate, "arg": sp.arg,
    "factorial": sp.factorial, "binomial": sp.binomial, "Rational": sp.Rational,
    "x": sp.Symbol("x"), "y": sp.Symbol("y"), "z": sp.Symbol("z"), "n": sp.Symbol("n"),
    "a": sp.Symbol("a"), "b": sp.Symbol("b"), "c": sp.Symbol("c"), "t": sp.Symbol("t"), "k": sp.Symbol("k"),
    "r": sp.Symbol("r"), "theta": sp.Symbol("theta"), "m": sp.Symbol("m"),
    "u": sp.Symbol("u"), "v": sp.Symbol("v"), "g": sp.Symbol("g"), "h": sp.Symbol("h"),
    "R": sp.Symbol("R"), "T": sp.Symbol("T"), "H": sp.Symbol("H"),
    "alpha": sp.Symbol("alpha"), "beta": sp.Symbol("beta"), "gamma": sp.Symbol("gamma"),
    "omega": sp.Symbol("omega"), "phi": sp.Symbol("phi"), "mu": sp.Symbol("mu"),
}


_UNICODE_MATH = str.maketrans({
    "−": "-", "–": "-", "—": "-", "×": "*", "·": "*", "÷": "/",
    "π": "pi", "θ": "theta", "ω": "omega", "∞": "oo",
    "α": "alpha", "β": "beta", "γ": "gamma", "μ": "mu", "φ": "phi",
    "²": "**2", "³": "**3", "⁴": "**4", "⁵": "**5",
    "½": "(1/2)", "¼": "(1/4)", "¾": "(3/4)",
})


def _normalize_math(s: str) -> str:
    out = (s or "").translate(_UNICODE_MATH).strip()
    # Turn √2 or √x into sqrt(2) / sqrt(x), and √(x+1) into sqrt(x+1)
    out = re.sub(r"√\s*\(", "sqrt(", out)
    out = re.sub(r"√\s*(\d+(?:\.\d+)?|[A-Za-z]+)", r"sqrt(\1)", out)
    return out.replace("√", "sqrt")


def _parse(s: str):
    s = _normalize_math(s)
    if not s:
        raise ValueError('Empty math expression')
    s = s.strip().replace("−", "-").replace("×", "*").replace("÷", "/").replace("√", "sqrt")
    if len(s) > 300 or not _ALLOWED.match(s):
        raise ValueError("unsupported characters")
    if any(int(n) > 170 for n in re.findall(r"factorial\s*\(\s*(\d+)\s*\)", s)):
        raise ValueError("factorial too large")
    if any(int(n) > 500 for n in re.findall(r"(?:\*\*|\^)\s*\(?\s*(\d+)", s)):
        raise ValueError("exponent too large")
    # `i` as imaginary unit only when not part of a longer identifier is handled by the dict
    glob = {"__builtins__": {}, "Integer": sp.Integer, "Float": sp.Float, "Rational": sp.Rational,
            "Symbol": sp.Symbol, "Function": sp.Function}
    return parse_expr(s, local_dict=dict(_NAMES), global_dict=glob, transformations=_TRANSFORMS, evaluate=True)


@lru_cache(maxsize=512)
def check(expr: str | None, expected: str | None) -> bool | None:
    """True / False when SymPy can decide; None when the pair can't be parsed (unverified, not wrong)."""
    if not expr or not expected:
        return None
    try:
        diff = sp.simplify(sp.expand(_parse(expr) - _parse(expected)))
        if diff == 0:
            return True
        # numeric fallback for forms simplify can't reduce (e.g. different radical forms)
        val = complex(sp.N(diff))
        return abs(val) < 1e-9
    except Exception:
        return None


def check_numeric(expr: str | None, expected: str | None, rel_tol: float = 0.02) -> bool | None:
    """Physics/engineering numeric check allowing small constant differences (e.g. g=9.8 vs 9.81 vs 10)."""
    exact = check(expr, expected)
    if exact is True or not expr or not expected:
        return exact
    try:
        a = complex(sp.N(_parse(expr)))
        b = complex(sp.N(_parse(expected)))
        if abs(a.imag) > 1e-6 or abs(b.imag) > 1e-6:
            return abs(a - b) <= rel_tol * max(abs(b), 1.0)
        return abs(a.real - b.real) <= rel_tol * max(abs(b.real), 1.0)
    except Exception:
        return None
