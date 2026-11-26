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


def _parse(s: str):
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
