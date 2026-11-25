"""Reusable Manim Community scenes driven by a tiny JSON spec (env SPEC), so the teacher sends ~100 tokens, not code.

Render: SPEC='{"template":"steps",...}' manim -qm templates.py Render
"""
from __future__ import annotations

import json
import math
import os

import numpy as np
from manim import (BLUE_E, DOWN, GREY_B, LEFT, ORIGIN, RIGHT, UP, WHITE, Arrow, ArrowVectorField, Axes, Circle, Create, DashedLine, Dot,
                   FadeIn, FadeOut, Indicate, Line, MathTex, NumberLine, NumberPlane, Rectangle, RoundedRectangle,
                   Scene, SurroundingRectangle, Tex, Text, TransformMatchingTex, ValueTracker, VGroup, Write,
                   always_redraw, config)

SPEC = json.loads(os.environ.get("SPEC", "{}"))
GREEN, SAGE, SAND, INK = "#2f7d4f", "#9cc58a", "#c9a35b", "#18261d"
config.background_color = "#f7faf4"
_SAFE = {k: getattr(np, k) for k in ("sin", "cos", "tan", "exp", "log", "sqrt", "abs", "pi", "e", "arcsin", "arccos", "arctan")}


def f_of(expr: str):
    code = compile(expr.replace("^", "**"), "<expr>", "eval")
    return lambda x, a=1.0: float(eval(code, {"__builtins__": {}}, {**_SAFE, "x": x, "a": a}))


def tex(s: str, **kw):
    return MathTex(s, color=INK, **kw)


def title(scene: Scene) -> None:
    if SPEC.get("title"):
        t = Text(SPEC["title"], font_size=34, color=GREEN, weight="BOLD").to_edge(UP, buff=0.4)
        scene.play(FadeIn(t, shift=DOWN * 0.2), run_time=0.6)


def caption(scene: Scene, s: str | None, old=None):
    if not s:
        return old
    c = Text(s, font_size=24, color=INK).to_edge(DOWN, buff=0.5)
    if old is not None:
        scene.play(FadeOut(old), FadeIn(c), run_time=0.5)
    else:
        scene.play(FadeIn(c), run_time=0.5)
    return c


class Render(Scene):
    def construct(self):
        title(self)
        getattr(self, "t_" + SPEC.get("template", "steps"), self.t_steps)()
        self.wait(1.2)

    # 1. equation steps: each line morphs into the next (great for derivations)
    def t_steps(self):
        lines = SPEC.get("lines") or ["a+b"]
        notes = SPEC.get("notes") or []
        cur = tex(lines[0], font_size=56)
        self.play(Write(cur), run_time=1.2)
        cap = caption(self, notes[0] if notes else None)
        for i, line in enumerate(lines[1:], 1):
            nxt = tex(line, font_size=56)
            self.play(TransformMatchingTex(cur, nxt), run_time=1.4)
            cur = nxt
            cap = caption(self, notes[i] if i < len(notes) else None, cap)
            self.wait(0.6)
        self.play(Indicate(cur, color=GREEN), run_time=1.0)

    # 2. binomial: choosing y from r of the n brackets
    def t_brackets(self):
        n, r = int(SPEC.get("n", 4)), int(SPEC.get("r", 2))
        boxes = VGroup(*[MathTex("(", "x", "+", "y", ")", color=INK, font_size=46) for _ in range(n)]).arrange(RIGHT, buff=0.3).shift(UP * 0.9)
        self.play(FadeIn(boxes, lag_ratio=0.15))
        import itertools
        combos = list(itertools.combinations(range(n), r))
        shown = combos[: int(SPEC.get("show", 6))]
        count = Text("ways found: 0", font_size=28, color=INK).shift(DOWN * 0.6)
        self.play(FadeIn(count))
        for k, c in enumerate(shown, 1):
            picks = VGroup(*[boxes[i][3] if i in c else boxes[i][1] for i in range(n)])  # y from chosen brackets, x from the rest
            word = MathTex(*["y" if i in c else "x" for i in range(n)], color=GREEN, font_size=40).shift(DOWN * 1.5)
            self.play(*[p.animate.set_color(GREEN).scale(1.25) for p in picks], FadeIn(word),
                      count.animate.become(Text(f"ways found: {k}", font_size=28, color=INK).move_to(count)), run_time=0.55)
            self.play(*[p.animate.set_color(INK).scale(0.8) for p in picks], FadeOut(word), run_time=0.3)
        res = tex(rf"\text{{coefficient of }} x^{{{n - r}}}y^{{{r}}} = {{}}^{{{n}}}C_{{{r}}} = {math.comb(n, r)}", font_size=42).shift(DOWN * 2.6)
        self.play(Write(res))

    # 3. a family of curves as a parameter slides
    def t_graph(self):
        xr, yr = SPEC.get("x", [-4, 4]), SPEC.get("y", [-3, 3])
        ax = Axes(x_range=[xr[0], xr[1], 1], y_range=[yr[0], yr[1], 1], x_length=10, y_length=5.2,
                  axis_config={"color": GREY_B}).shift(DOWN * 0.3)
        f = f_of(SPEC.get("expr", "a*x**2"))
        a0, a1 = SPEC.get("a", [1, 3])
        a = ValueTracker(a0)
        curve = always_redraw(lambda: ax.plot(lambda x: max(min(f(x, a.get_value()), yr[1] + 2), yr[0] - 2), color=GREEN, stroke_width=5))
        lab = always_redraw(lambda: Text(f"a = {a.get_value():.2f}", font_size=28, color=INK).to_corner(UP + RIGHT).shift(DOWN * 0.8))
        self.play(Create(ax), run_time=0.8)
        self.play(Create(curve), FadeIn(lab))
        self.play(a.animate.set_value(a1), run_time=3.5)
        self.play(a.animate.set_value(a0), run_time=2.0)

    # 4. Argand plane: points and what multiplying by i / conjugating does
    def t_argand(self):
        plane = NumberPlane(x_range=[-5, 5], y_range=[-4, 4], x_length=8.5, y_length=6.6,
                            background_line_style={"stroke_color": SAGE, "stroke_opacity": 0.35}).shift(DOWN * 0.3)
        self.play(Create(plane), run_time=0.8)
        for z in SPEC.get("points", [[2, 1]]):
            p = plane.c2p(*z)
            d, arr = Dot(p, color=GREEN), Arrow(plane.c2p(0, 0), p, buff=0, color=GREEN)
            self.play(Create(arr), FadeIn(d))
            for op in SPEC.get("ops", ["rotate"]):
                if op == "rotate":  # multiply by i: rotate 90 degrees
                    q = plane.c2p(-z[1], z[0])
                    self.play(arr.animate.put_start_and_end_on(plane.c2p(0, 0), q), d.animate.move_to(q), run_time=1.5)
                    z = [-z[1], z[0]]
                elif op == "conjugate":
                    q = plane.c2p(z[0], -z[1])
                    self.play(arr.animate.put_start_and_end_on(plane.c2p(0, 0), q), d.animate.move_to(q), run_time=1.2)
                    z = [z[0], -z[1]]
                elif op == "modulus":
                    c = Circle(radius=np.hypot(*z) * plane.get_x_unit_size(), color=SAND).move_to(plane.c2p(0, 0))
                    self.play(Create(c), run_time=1.2)

    # 5. vectors: tip-to-tail addition / components (physics)
    def t_vectors(self):
        plane = NumberPlane(x_range=[-1, 8], y_range=[-1, 6], x_length=8, y_length=5.4,
                            background_line_style={"stroke_color": SAGE, "stroke_opacity": 0.3}).shift(DOWN * 0.3)
        self.play(Create(plane), run_time=0.6)
        start = np.array([0.0, 0.0])
        arrows = []
        for v, colour in zip(SPEC.get("vectors", [[3, 1], [1, 3]]), [GREEN, SAND, BLUE_E, INK]):
            end = start + np.array(v, dtype=float)
            a = Arrow(plane.c2p(*start), plane.c2p(*end), buff=0, color=colour, stroke_width=6)
            self.play(Create(a), run_time=0.9)
            arrows.append(a)
            start = end
        res = Arrow(plane.c2p(0, 0), plane.c2p(*start), buff=0, color="#a8442a", stroke_width=7)
        self.play(Create(res), run_time=1.0)
        self.play(FadeIn(Text("resultant", font_size=26, color="#a8442a").next_to(res.get_center(), UP + LEFT, buff=0.2)))

    # 6. Pascal's triangle builds row by row
    def t_pascal(self):
        rows = int(SPEC.get("rows", 6))
        tri = VGroup()
        for n in range(rows):
            row = VGroup(*[Text(str(math.comb(n, k)), font_size=30, color=INK) for k in range(n + 1)]).arrange(RIGHT, buff=0.55)
            tri.add(row)
        tri.arrange(DOWN, buff=0.32).shift(DOWN * 0.3)
        for row in tri:
            self.play(FadeIn(row, lag_ratio=0.2), run_time=0.5)
        h = SPEC.get("highlight", rows - 1)  # a row number, or [[row, k], ...] pairs: highlight the last row named
        hi = int(max(x[0] for x in h) if isinstance(h, list) and h and isinstance(h[0], list) else h[0] if isinstance(h, list) and h else h)
        if 0 <= hi < rows:
            self.play(Indicate(tri[hi], color=GREEN))

    # 7. projectile: trajectory traced for given speed and angle
    def t_projectile(self):
        v, th, g = float(SPEC.get("v", 20)), math.radians(float(SPEC.get("angle", 45))), 9.8
        T, R, H = 2 * v * math.sin(th) / g, v * v * math.sin(2 * th) / g, (v * math.sin(th)) ** 2 / (2 * g)
        ax = Axes(x_range=[0, R * 1.1, max(1, round(R / 5))], y_range=[0, H * 1.3, max(1, round(H / 4))], x_length=10, y_length=4.8,
                  axis_config={"color": GREY_B}).shift(DOWN * 0.4)
        self.play(Create(ax), run_time=0.7)
        t = ValueTracker(0)
        ball = always_redraw(lambda: Dot(ax.c2p(v * math.cos(th) * t.get_value(), v * math.sin(th) * t.get_value() - g * t.get_value() ** 2 / 2), color=GREEN, radius=0.12))
        path = always_redraw(lambda: ax.plot(lambda x: x * math.tan(th) - g * x * x / (2 * v * v * math.cos(th) ** 2),
                                             x_range=[0, max(1e-3, v * math.cos(th) * t.get_value())], color=SAND))
        self.add(path, ball)
        self.play(t.animate.set_value(T), run_time=3.5, rate_func=lambda s: s)
        info = tex(rf"R = {R:.1f}\,\text{{m}},\; H = {H:.1f}\,\text{{m}},\; T = {T:.2f}\,\text{{s}}", font_size=38).to_edge(DOWN, buff=0.4)
        self.play(Write(info))

    # 8. number line: intervals / inequalities
    def t_numberline(self):
        lo, hi = SPEC.get("range", [-5, 5])
        nl = NumberLine(x_range=[lo, hi, 1], length=11, include_numbers=True, color=INK).shift(DOWN * 0.2)
        self.play(Create(nl))
        for a, b in SPEC.get("intervals", [[-1, 3]]):
            seg = Line(nl.n2p(a), nl.n2p(b), color=GREEN, stroke_width=12)
            self.play(Create(seg), run_time=0.9)

    # 9. key points revealed one by one (summary / recap)
    def t_points(self):
        items = SPEC.get("items") or ["idea"]
        group = VGroup(*[tex(s, font_size=40) if SPEC.get("math", True) else Text(s, font_size=30, color=INK) for s in items])
        group.arrange(DOWN, aligned_edge=LEFT, buff=0.45).shift(DOWN * 0.2)
        for g in group:
            self.play(FadeIn(g, shift=RIGHT * 0.3), run_time=0.7)
            self.wait(0.4)

    # ---------------- physics ----------------
    # 10. travelling wave y = A sin(kx - wt); "second": a second wave and their superposition (interference / beats)
    def t_wave(self):
        A, lam, v = float(SPEC.get("A", 1)), float(SPEC.get("wavelength", 4)), float(SPEC.get("speed", 2))
        k, w = 2 * math.pi / lam, 2 * math.pi * v / lam
        ax = Axes(x_range=[0, 12, 2], y_range=[-2.5 * A, 2.5 * A, A], x_length=11, y_length=4.4, axis_config={"color": GREY_B}).shift(DOWN * 0.3)
        t = ValueTracker(0)
        sec = SPEC.get("second")  # {"A":..,"wavelength":..,"speed":..,"phase":..}
        self.play(Create(ax), run_time=0.6)
        w1 = always_redraw(lambda: ax.plot(lambda x: A * math.sin(k * x - w * t.get_value()), color=GREEN, stroke_width=4))
        self.add(w1)
        if sec:
            A2, l2, v2, ph = float(sec.get("A", A)), float(sec.get("wavelength", lam)), float(sec.get("speed", v)), float(sec.get("phase", 0))
            k2, w2 = 2 * math.pi / l2, 2 * math.pi * v2 / l2
            wv2 = always_redraw(lambda: ax.plot(lambda x: A2 * math.sin(k2 * x - w2 * t.get_value() + ph), color=SAND, stroke_width=3))
            tot = always_redraw(lambda: ax.plot(lambda x: A * math.sin(k * x - w * t.get_value()) + A2 * math.sin(k2 * x - w2 * t.get_value() + ph),
                                                color="#a8442a", stroke_width=5))
            self.add(wv2, tot)
        lab = tex(rf"\lambda = {lam:g},\; v = {v:g},\; f = {v / lam:.2g}", font_size=34).to_edge(DOWN, buff=0.35)
        self.play(FadeIn(lab))
        self.play(t.animate.set_value(float(SPEC.get("seconds", 4))), run_time=float(SPEC.get("seconds", 4)), rate_func=lambda s: s)

    # 11. simple harmonic motion: a mass on a spring with its x-t graph drawn live beside it
    def t_shm(self):
        A, om = float(SPEC.get("A", 1.5)), float(SPEC.get("omega", 2.0))
        ph = float(SPEC.get("phase", 0))
        ax = Axes(x_range=[0, 8, 1], y_range=[-2, 2, 1], x_length=7.2, y_length=3.6, axis_config={"color": GREY_B}).shift(RIGHT * 2.2 + DOWN * 0.3)
        wall = Line(UP * 1.2, DOWN * 1.2, color=INK).shift(LEFT * 6)
        t = ValueTracker(0)
        x = lambda: A * math.cos(om * t.get_value() + ph)  # noqa: E731
        block = always_redraw(lambda: RoundedRectangle(width=0.8, height=0.8, corner_radius=0.1, color=GREEN, fill_opacity=0.8).move_to(LEFT * 3.4 + RIGHT * x() * 0.7 + DOWN * 0.3))
        spring = always_redraw(lambda: Line(LEFT * 6 + DOWN * 0.3, block.get_left(), color=SAND, stroke_width=6))
        trace = always_redraw(lambda: ax.plot(lambda s: A * math.cos(om * s + ph), x_range=[0, max(1e-3, t.get_value())], color=GREEN))
        dot = always_redraw(lambda: Dot(ax.c2p(t.get_value(), x()), color="#a8442a"))
        self.play(Create(wall), Create(ax), run_time=0.6)
        self.add(spring, block, trace, dot)
        self.play(FadeIn(tex(rf"x = {A:g}\cos({om:g}t), \; T = {2 * math.pi / om:.2f}\,s", font_size=34).to_edge(DOWN, buff=0.35)))
        self.play(t.animate.set_value(8), run_time=6, rate_func=lambda s: s)

    # 12. electric field of point charges: field arrows + the charges ("charges": [[x, y, q], ...])
    def t_field(self):
        ch = SPEC.get("charges") or [[-2, 0, 1], [2, 0, -1]]

        def E(p):
            v = np.zeros(3)
            for cx, cy, q in ch:
                d = p - np.array([cx, cy, 0.0])
                r = max(np.linalg.norm(d), 0.35)
                v += q * d / r ** 3
            n = np.linalg.norm(v)
            return v / n * min(n, 1.5) * 0.9 if n else v
        field = ArrowVectorField(E, x_range=[-6, 6, 0.8], y_range=[-3.2, 3.2, 0.8], colors=[SAGE, GREEN, "#a8442a"])
        self.play(Create(field), run_time=1.6)
        for cx, cy, q in ch:
            c = Circle(radius=0.28, color="#a8442a" if q > 0 else BLUE_E, fill_opacity=1).move_to([cx, cy, 0])
            self.play(FadeIn(c), FadeIn(Text("+" if q > 0 else "-", font_size=30, color=WHITE).move_to(c)), run_time=0.4)

    # ---------------- chemistry (and atomic physics) ----------------
    # 13. energy levels and transitions (Bohr atom, spectra): "levels": [[label, E], ...], "jumps": [[from, to], ...]
    def t_levels(self):
        lv = SPEC.get("levels") or [["n=1", -13.6], ["n=2", -3.4], ["n=3", -1.51], ["n=4", -0.85]]
        jumps = SPEC.get("jumps") or [[3, 1], [2, 1], [3, 2]]
        lo, hi = min(e for _, e in lv), max(e for _, e in lv)
        y = lambda e: -2.8 + 5.4 * (e - lo) / ((hi - lo) or 1)  # noqa: E731
        lines = []
        for lab, e in lv:
            ln = Line(LEFT * 3.5, RIGHT * 2.5, color=INK).shift(UP * y(e))
            self.play(Create(ln), FadeIn(Text(f"{lab}   {e:g} eV", font_size=22, color=INK).next_to(ln, RIGHT)), run_time=0.35)
            lines.append(ln)
        for k, (a, b) in enumerate(jumps):
            ea, eb = lv[a - 1][1], lv[b - 1][1]
            x0 = -3 + k * 1.1
            arr = Arrow([x0, y(ea), 0], [x0, y(eb), 0], buff=0, color=GREEN if eb < ea else SAND, stroke_width=5)
            self.play(Create(arr), run_time=0.7)
            self.play(FadeIn(Text(f"{abs(ea - eb):.2f} eV", font_size=20, color=GREEN).next_to(arr, LEFT, buff=0.1)), run_time=0.3)

    # 14. reaction approaching equilibrium: A <=> B with rate constants kf, kb ([A], [B] vs time; Q -> K)
    def t_equilibrium(self):
        kf, kb, A0 = float(SPEC.get("kf", 0.6)), float(SPEC.get("kb", 0.3)), float(SPEC.get("A0", 1.0))
        ax = Axes(x_range=[0, 10, 2], y_range=[0, A0 * 1.15, A0 / 4], x_length=10, y_length=4.6, axis_config={"color": GREY_B}).shift(DOWN * 0.3)
        Beq = A0 * kf / (kf + kb)
        Bt = lambda s: Beq * (1 - math.exp(-(kf + kb) * s))  # noqa: E731
        t = ValueTracker(0)
        cA = always_redraw(lambda: ax.plot(lambda s: A0 - Bt(s), x_range=[0, max(1e-3, t.get_value())], color=GREEN, stroke_width=5))
        cB = always_redraw(lambda: ax.plot(Bt, x_range=[0, max(1e-3, t.get_value())], color=SAND, stroke_width=5))
        self.play(Create(ax), run_time=0.6)
        self.add(cA, cB)
        self.play(FadeIn(Text("[A]", font_size=24, color=GREEN).to_corner(UP + LEFT).shift(DOWN * 1 + RIGHT * 1)),
                  FadeIn(Text("[B]", font_size=24, color=SAND).to_corner(UP + LEFT).shift(DOWN * 1.5 + RIGHT * 1)))
        self.play(t.animate.set_value(10), run_time=5, rate_func=lambda s: s)
        self.play(Create(DashedLine(ax.c2p(0, Beq), ax.c2p(10, Beq), color=INK)),
                  Write(tex(rf"K = \frac{{[B]}}{{[A]}} = \frac{{k_f}}{{k_b}} = {kf / kb:.2g}", font_size=36).to_edge(DOWN, buff=0.3)))
