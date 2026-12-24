"""Static audit of teacher text for formatting risks (rerunnable). Usage: python scan.py [db] [doc_id]
Reports: student complaints about formatting, and counts + examples of risky patterns in teacher messages and sheets."""
import re
import sqlite3
import sys
from collections import Counter, defaultdict

db = sys.argv[1] if len(sys.argv) > 1 else "data/tutor.db"
doc = int(sys.argv[2]) if len(sys.argv) > 2 else 3
con = sqlite3.connect(db)
strip_meta = lambda t: re.sub(r"```meta[\s\S]*?```", "", t or "")
blocks = lambda t: re.sub(r"```(?!meta)\w*[\s\S]*?```", "", t)  # drop sim/manim/etc code blocks

PATTERNS = {
    "$$ opener with content on same line (dropped by remark-math)": r"(?m)^[ \t>]*\$\$(?=[^\s$])(?!.*\$\$)",
    "$$ closer with content before it": r"(?m)^(?![ \t>]*\$\$).+\S\$\$[ \t]*$",
    "$$ block hugging previous line (no blank line)": r"(?m)^[^\n$>][^\n]*\S\n[ \t>]*\$\$",
    "\\boxed outside $..$ or lost backslash ('oxed')": r"(?<![\\$])\b(oxed\{|\\boxed\{)",
    "==highlight== wrapping maths": r"==[^=\n]*\$[^=\n]*==",
    "nCr written without {} (^{n}C / nC_r ambiguity)": r"(?<![{}])\^\{?[a-z0-9+\-]+\}?C_",
    "\\( \\) or \\[ \\] delimiters": r"\\\(|\\\[",
    "bare LaTeX command outside $": None,  # computed below
    "odd number of $ on a line (unbalanced)": None,
    "markdown heading inside numbered step": r"(?m)^\s*\d+\.\s+#+ ",
}

def bare_latex(t):
    out = []
    for line in t.splitlines():
        parts = re.split(r"\$\$[\s\S]*?\$\$|\$[^$\n]+\$|`[^`]*`", line)
        if any(re.search(r"\\[a-zA-Z]{2,}", p) for p in parts):
            out.append(line.strip())
    return out

def unbalanced(t):
    return [l.strip() for l in t.splitlines() if (l.count("$") - 2 * l.count("$$")) % 2 and "`" not in l]

rows = con.execute("SELECT id, role, text FROM messages WHERE doc_id=? ORDER BY id", (doc,)).fetchall()
sheets = con.execute("SELECT id, title, markdown FROM sheets WHERE doc_id=?", (doc,)).fetchall()
print(f"doc {doc}: {len(rows)} messages ({sum(r[1]=='tutor' for r in rows)} teacher), {len(sheets)} documents\n")

print("== Student complaints about formatting ==")
for i, role, text in rows:
    if role == "student" and re.search(r"format|mess|glitch|render|red\b|broken|oxed|latex|weird", text or "", re.I):
        print(f"  msg {i}: {text[:160]!r}")

hits = defaultdict(list)
for src, i, text in [("msg", r[0], r[2]) for r in rows if r[1] == "tutor"] + [("sheet", s[0], s[2]) for s in sheets]:
    t = blocks(strip_meta(text))
    for name, pat in PATTERNS.items():
        found = bare_latex(t) if name.startswith("bare") else unbalanced(t) if name.startswith("odd") else re.findall(pat, t)
        for f in found:
            hits[name].append((src, i, f if isinstance(f, str) else str(f)))

print("\n== Risky patterns in teacher text (count, where, example) ==")
for name in PATTERNS:
    h = hits.get(name, [])
    where = Counter(f"{s}{i}" for s, i, _ in h)
    ex = next((x for _, _, x in h if x.strip()), "")
    print(f"  {len(h):4}  {name}")
    if h:
        print(f"        in: {', '.join(list(where)[:8])}{' …' if len(where) > 8 else ''}")
        print(f"        e.g. {ex[:120]!r}")
