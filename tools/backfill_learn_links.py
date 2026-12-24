"""One-off: add [[learn:...]] links to the Binomial Theorem notes published before the reader had them (sheets 3, 5).

Usage: python tools/backfill_learn_links.py <path to tutor.db>
Idempotent: a sheet that already has a [[learn:...]] line is left alone. Back up the database first.
"""
import re
import sqlite3
import sys

# sheet 5, "Complete Study Notes for CTS-1": (concept number, problem type number) -> sections that teach it
S5 = {
    (1, 1): ["Why the Key Identities Work", "1.2 Key Formulas Summary"],
    (1, 2): ["Why the Key Identities Work", "1.3 Interactive Visual: Pascal's Triangle & Identity Explorer"],
    (1, 3): ["Why the Key Identities Work", "1.2 Key Formulas Summary"],
    (2, 1): ["2.1 Intuition First (From Basics)", "2.2 Key Formulas & Observations"],
    (2, 2): ["2.2 Key Formulas & Observations"],
    (2, 3): ["2.2 Key Formulas & Observations"],
    (3, 1): ["3.1 Intuition First (From Basics)"],
    (3, 2): ["3.2 How to Find a Specific Power", "3.1 Intuition First (From Basics)"],
    (3, 3): ["3.2 How to Find a Specific Power"],
    (4, 1): ["4.1 Intuition First (From Basics)", "4.2 Terms vs. Coefficients"],
    (4, 2): ["4.1 Intuition First (From Basics)"],
    (4, 3): ["4.2 Terms vs. Coefficients"],
    (5, 1): ["5.2 Exact Term Count Formula", "5.1 Intuition First (From Basics)"],
    (5, 2): ["5.1 Intuition First (From Basics)"],
    (5, 3): ["5.2 Exact Term Count Formula", "5.1 Intuition First (From Basics)"],
}
# sheet 3, "General Term & Middle Term": problem heading prefix -> sections
S3 = {
    "Worked Example 1": ["2.1 Combinatorial Intuition", "2.2 Standard Forms & Variations"],
    "Worked Example 2": ["2.3 General Strategy for Specific Power & Constant Term Problems"],
    "Worked Example 3": ["3.2 Formal Rules: Even Index vs Odd Index"],
    "Worked Example 4": ["3.3 Core Properties of Middle Terms", "3.2 Formal Rules: Even Index vs Odd Index"],
    "CTS Problem 1": ["2.1 Combinatorial Intuition", "2.3 General Strategy for Specific Power & Constant Term Problems"],
    "CTS Problem 2": ["2.3 General Strategy for Specific Power & Constant Term Problems", "2.2 Standard Forms & Variations"],
    "CTS Problem 3": ["3.2 Formal Rules: Even Index vs Odd Index"],
    "CTS Problem 4": ["3.2 Formal Rules: Even Index vs Odd Index", "3.3 Core Properties of Middle Terms"],
}


def headings(md: str) -> list[str]:
    out, fence = [], False
    for line in md.split("\n"):
        if re.match(r"\s*```", line):
            fence = not fence
        elif not fence and (m := re.match(r"#{1,6}\s+(.+)", line)):
            out.append(m.group(1))
    return out


def check(md: str, targets: list[str]) -> None:
    """Every target must start a real heading, so the reader resolves it exactly."""
    hs = headings(md)
    for t in targets:
        if not any(h.startswith(t) for h in hs):
            raise SystemExit(f"no heading starts with {t!r}")


def link5(md: str) -> str:
    out, concept, typ, fence = [], 0, 0, False
    for line in md.split("\n"):
        out.append(line)
        if re.match(r"\s*```", line):
            fence = not fence
        if fence:
            continue
        if m := re.match(r"##\s+Concept\s+(\d+)", line):
            concept, typ = int(m.group(1)), 0
        elif m := re.match(r"####\s+Type\s+(\d+)", line):
            typ = int(m.group(1))
        elif re.match(r"\*\*Problem\s+\d+[A-Z]", line):
            out.append(f"[[learn:{'|'.join(S5[(concept, typ)])}]]")
    return "\n".join(out)


def link3(md: str) -> str:
    out, fence = [], False
    for line in md.split("\n"):
        out.append(line)
        if re.match(r"\s*```", line):
            fence = not fence
        if not fence and (m := re.match(r"#{3,4}\s+((?:Worked Example|CTS Problem) \d+)", line)):
            out.append(f"[[learn:{'|'.join(S3[m.group(1)])}]]")
    return "\n".join(out)


def main(db: str) -> None:
    con = sqlite3.connect(db)
    for sid, fn, table in ((5, link5, S5), (3, link3, S3)):
        md = con.execute("SELECT markdown FROM sheets WHERE id=?", (sid,)).fetchone()[0]
        if "[[learn:" in md:
            print(f"sheet {sid}: already linked")
            continue
        check(md, [t for ts in table.values() for t in ts])
        new = fn(md)
        n = new.count("[[learn:")
        con.execute("UPDATE sheets SET markdown=? WHERE id=?", (new, sid))
        print(f"sheet {sid}: {n} problems linked")
    con.commit()


if __name__ == "__main__":
    main(sys.argv[1])
