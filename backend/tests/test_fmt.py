"""Teacher text is tidied before it is saved; code blocks (sims, meta) are never touched."""
import json

from app.fmt import clean


def test_display_maths_gets_its_own_lines_and_blank_lines():
    assert clean("You wrote:\n$$K = \\frac{p^2}{2m}$$\nSince K") == "You wrote:\n\n$$\nK = \\frac{p^2}{2m}\n$$\n\nSince K"
    assert clean("Here:\n$$\\begin{aligned}\na &= b \\\\\n&= c\n\\end{aligned}$$\nNext") == \
        "Here:\n\n$$\n\\begin{aligned}\na &= b \\\\\n&= c\n\\end{aligned}\n$$\n\nNext"
    assert clean("> **Key idea:** linked by:\n> $$K = x$$") == "> **Key idea:** linked by:\n>\n> $$\n> K = x\n> $$"


def test_delimiters_boxed_and_ncr():
    assert clean("so \\(x^2\\) and \\[y\\]") == "so $x^2$ and $$y$$"
    assert clean("4. Result: oxed{8}") == "4. Result: \\boxed{8}"
    assert clean("$^nC_r + nC_{r-1}$") == "${}^{n}C_r + {}^{n}C_{r-1}$"
    assert clean("$\\boxed{5}$ and ${}^{n}C_r$") == "$\\boxed{5}$ and ${}^{n}C_r$"  # already fine: unchanged


def test_row_breaks_are_not_mistaken_for_delimiters():
    s = "$$\n\\begin{aligned}\na &= 1 \\\\(b) &= 2 \\\\[4pt]\nc &= 3\n\\end{aligned}\n$$"
    assert clean(s) == s


def test_code_and_meta_blocks_untouched_and_idempotent():
    meta = {"move": "explain", "expect": {"question": "$^nC_r$?", "answer": "x"}}
    text = "Text\n$$x$$\nmore\n\n```meta\n" + json.dumps(meta) + "\n```\n```sim\nlet a = '$$b$$'\n```"
    out = clean(text)
    assert "```meta\n" + json.dumps(meta) + "\n```" in out and "let a = '$$b$$'" in out
    assert clean(out) == out


def _msg(db, text):
    from conftest import BINOMIAL
    mid = db.execute("INSERT INTO messages(doc_id,role,text,kind) VALUES(?,?,?,?)", (BINOMIAL, "tutor", text, "turn")).lastrowid
    db.commit()
    return mid


def test_repair_fixes_only_the_maths_and_keeps_blocks(fake_llm, db, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    meta = '```meta\n{"move":"explain","expect":{"answer":"B"}}\n```'
    mid = _msg(db, "So $x^{n-1$ is it.\n\n" + meta)
    async def ask(prompt, **kw):
        assert "x^{n-1$" in prompt and "⟦BLOCK0⟧" in prompt and '"move"' not in prompt  # blocks never sent
        return "So $x^{n-1}$ is it.\n\n⟦BLOCK0⟧"
    import app.main as m
    monkeypatch.setattr(m.llm, 'ask', ask)
    r = c.post(f"/api/msg/{mid}/repair", json={"errors": ["KaTeX parse error: Expected '}'"]}).json()
    assert r["repaired"] and r["text"] == "So $x^{n-1}$ is it.\n\n" + meta
    assert db.execute("SELECT text FROM messages WHERE id=?", (mid,)).fetchone()[0] == r["text"]
    assert c.post(f"/api/msg/{mid}/repair", json={"errors": ["again"]}).json()["repaired"] is False  # once per message


def test_repair_refuses_a_rewrite_that_drops_a_block(fake_llm, db, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    import app.main as m
    mid = _msg(db, "Broken $\\frac{1}{$ here.\n\n```meta\n{}\n```")
    async def ask(prompt, **kw):
        return "Broken $\\frac{1}{2}$ here."  # lost the ⟦BLOCK0⟧ marker
    monkeypatch.setattr(m.llm, 'ask', ask)
    r = TestClient(app).post(f"/api/msg/{mid}/repair", json={"errors": ["x"]}).json()
    assert r["repaired"] is False and "```meta" in r["text"]
