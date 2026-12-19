"""Tidy teacher text once, before it is saved, so the stored text is already well formed (the renderer applies the
same repairs to older text; frontend/src/Md.tsx spaceDisplay is the reference for rule 2).

1. \\( \\) and \\[ \\] become $ and $$.
2. Display maths gets fences on lines of their own and a blank line before and after ("text\\n$$x$$" was squashed
   into the sentence; "$$\\begin{aligned}" lost its first line).
3. A \\boxed that lost its "\\b" ("oxed{") gets it back.
4. Binomial coefficients get a base for the superscript: "^nC_r" / "nC_r" become "{}^{n}C_{r}" (inside maths).
Fenced code blocks (sims, animations, the meta block) are never touched.
"""
from __future__ import annotations

import re

# Documents are read in the app's reader (frontend/src/docnav.ts), which turns these into "Stuck? Learn" jumps.
# The last sentence names the two maths mistakes long documents made (the renderer repairs them too, see Md.tsx).
LEARN_RULE = ("Give every problem, worked example and practice question its own heading or a bold label "
              "(\"**Problem 3:**\"). Straight after its statement, add a line `[[learn:<exact text of the heading that "
              "teaches what it needs>]]` (several: `[[learn:A|B]]`) so a stuck student can jump to that theory. Put the "
              "working after a line `*Solution:*`, and keep theory under its own headings, apart from the problems. "
              "Never put $...$ inside another formula: write labels such as \"Trap 1 ($m$ vs $n$)\" as **bold text**, "
              "not \\textbf inside maths, and keep page citations outside formulas.")

_FENCE = re.compile(r"(```[\s\S]*?```)")
_OXED = re.compile(r"(?<![\\A-Za-z])oxed\{")
_BARE_SUP = re.compile(r"(?<![}\w\\)])\^(\{[^{}]+\}|[A-Za-z0-9])C_")


def _space_display(s: str) -> str:
    out: list[str] = []
    open_ = after = False
    q = ""
    for line in s.split("\n"):
        m = re.match(r"^((?:\s*>)*\s*)\$\$", line)
        pre = re.match(r"^((?:\s*>)*\s*)", line).group(1)
        if after and line.strip() and line.strip() != pre.strip():
            out.append(q.rstrip())
        after = False
        if not open_ and m:
            q = m.group(1)
            if out and out[-1].strip() != q.strip():
                out.append(q.rstrip())
            rest = line[m.end():]
            one = re.match(r"^([\s\S]*?)\$\$\s*$", rest)
            if one:  # "$$x$$" alone on a line is inline maths to the renderer: make it a real display block
                after = True
                out.extend([q + "$$", q + one.group(1).strip(), q + "$$"] if one.group(1).strip() else [line])
                continue
            if "$$" in rest:
                after = True
                out.append(line)
                continue
            open_ = True
            out.append(q + "$$")
            if rest.strip():
                out.append(q + rest.strip())
            continue
        if open_ and "$$" in line:
            open_, after = False, True
            body = line[: line.rfind("$$")]
            if body.strip() and body.strip() != q.strip():
                out.append(body.rstrip())
            out.append(q + "$$")
            continue
        out.append(line)
    return "\n".join(out)


def _maths(s: str, fn) -> str:
    """Apply fn to the inside of every $...$ and $$...$$ span."""
    return re.sub(r"(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)", lambda m: fn(m.group(0)), s)


def _ncr(m: str) -> str:
    from .ledger import tex
    return _BARE_SUP.sub(lambda x: "{}^" + (x.group(1) if x.group(1).startswith("{") else "{" + x.group(1) + "}") + "C_", tex(m))


def clean(text: str) -> str:
    if not text:
        return text
    parts = _FENCE.split(text)
    for i in range(0, len(parts), 2):  # even parts are prose; odd parts are fenced blocks, left alone
        p = parts[i]
        p = re.sub(r"(?<!\\)\\\(([\s\S]+?)(?<!\\)\\\)", r"$\1$", p)  # not "\\(" (row break + bracket)
        p = re.sub(r"(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]", r"$$\1$$", p)  # not "\\[4pt]"
        p = _OXED.sub(r"\\boxed{", p)
        p = _maths(p, _ncr)
        parts[i] = _space_display(p)
    return "".join(parts)
