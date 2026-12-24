"""Every test runs on a throwaway copy of the real database, with Gemini replaced by a fake.

The copy is made before the app is imported (the DB path is read at import time), so nothing here can touch
data/tutor.db. Tests that want a model reply set `fake_llm.reply` / `fake_llm.json`.
"""
import json
import os
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
_tmp = Path(tempfile.mkdtemp(prefix="jee-test-"))
_db = _tmp / "tutor.db"
_real_db = ROOT / "data" / "tutor.db"
if _real_db.exists():
    src = sqlite3.connect(_real_db)
    dst = sqlite3.connect(_db)
    src.backup(dst)  # consistent copy even while the real server is writing
    src.close(); dst.close()
else:
    pass  # fresh clone: no database yet; the app initializes its own schema in the temp copy
os.environ["JEE_DB"] = str(_db)
sys.path.insert(0, str(ROOT / "backend"))

from app import agent, curriculum, ledger, llm, teacher, tutor  # noqa: E402
from app import fastocr  # noqa: E402

# tests never start real OCR (Apple Vision or the 1 GB PaddleOCR model) against the copied database
tutor.kick_quality = lambda: None
fastocr.start = lambda doc_id: None
fastocr.read_now = lambda doc_id: 0

def _seed_fresh_clone():
    """Give a fresh clone the two chapters the tests name (docs 1 and 3), so the suite runs
    with no developer database: real (tiny) PDFs the page renderer can open, a taught/todo
    ledger, a question bank with locked and ready questions, and a cached animation."""
    import fitz  # pymupdf

    con = ledger.db()
    for name, doc_id, npages in (("complex.pdf", 1, 3), ("binomial.pdf", 3, 4)):
        pdf = DATA / "seed" / name
        pdf.parent.mkdir(parents=True, exist_ok=True)
        doc = fitz.open()
        for n in range(npages):
            page = doc.new_page()
            page.insert_text((72, 72), f"{name} page {n + 1}: alpha and beta ideas")
        doc.save(pdf)
        con.execute("INSERT OR IGNORE INTO documents(id,sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?,?)",
                    (doc_id, f"seed-{doc_id}", name, str(pdf), "module", "Maths", "Binomial theorem" if doc_id == 3 else "Complex numbers", npages))
        for n in range(1, npages + 1):
            con.execute("INSERT INTO pages(doc_id,n,text,clean) VALUES(?,?,?,?)",
                        (doc_id, n, f"page {n} text", f"Chapter {doc_id} page {n} with worked ideas"))
    for i, (name, pf, pt, page, status) in enumerate([
            ("Alpha definition", 1, 2, 1, "todo"),
            ("Alpha rule", 2, 2, 2, "taught"),
            ("Beta identity", 3, 4, 3, "todo"),
            ("Gamma trick", 4, 4, 4, "checked")]):
        con.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement,page,status,ts) VALUES(?,?,?,?,?,?,?,?)",
                    (3, "Alpha" if i < 2 else "Beta", i, name, f"{name}: statement", page, status, 0))
    con.execute("INSERT INTO concepts(doc_id,idx,name,page_from,page_to,prereqs,weight,traps) VALUES(3,0,'Alpha',1,2,'[]','high','[]')")
    con.execute("INSERT INTO concepts(doc_id,idx,name,page_from,page_to,prereqs,weight,traps) VALUES(3,1,'Beta',3,4,'[]','medium','[]')")
    con.execute("INSERT INTO built(doc_id,what,pages,ts) VALUES(3,'map',4,0)")
    con.execute("INSERT INTO lessons(doc_id,start_page,end_page,data) VALUES(3,1,2,?)",
                (json.dumps({"ideas": [{"name": "Alpha rule", "statement": "statement"}]}),))
    con.execute("INSERT INTO skills(doc_id,concept,p,attempts) VALUES(3,'Alpha',0.5,2)")
    con.execute("INSERT INTO messages(doc_id,role,text,ts) VALUES(3,'student','hello',0)")
    for k, idea_name in enumerate(["Delta limit", "Epsilon series", "Zeta lemma"], start=4):
        con.execute("INSERT INTO ideas(doc_id,concept,idx,name,statement,page,status,ts) VALUES(?,?,?,?,?,?,?,?)",
                    (3, "Beta", k, idea_name, f"{idea_name}: statement", 4, "todo", 0))
    qids = []
    for j, (label, concept) in enumerate([("1", "Alpha"), ("2", "Alpha"), ("3", "Beta"), ("4", "Beta"),
                                          ("5", "Alpha"), ("6", "Beta"), ("7", "Beta"), ("8", "Alpha")]):
        qids.append(con.execute("INSERT INTO questions(doc_id,chapter_doc,page,label,text,options,concept,difficulty) "
                                "VALUES(?,?,1,?,?,?,?,1)",
                                (3, 3, label, f"Question {label}", '[]', concept)).lastrowid)
    by_name = {r["name"]: r["id"] for r in con.execute("SELECT id, name FROM ideas WHERE doc_id=3").fetchall()}
    todo_id, taught_id, checked_id = by_name["Alpha definition"], by_name["Alpha rule"], by_name["Gamma trick"]
    # every todo idea keeps a locked question behind it, so a test teaching one idea never empties the bank
    for qid, iid in [(qids[0], todo_id), (qids[1], taught_id), (qids[2], by_name["Beta identity"]),
                     (qids[3], taught_id), (qids[4], checked_id), (qids[5], by_name["Delta limit"]),
                     (qids[6], by_name["Epsilon series"]), (qids[7], by_name["Zeta lemma"])]:
        con.execute("INSERT OR IGNORE INTO qneeds(qid,idea_id) VALUES(?,?)", (qid, iid))
    con.execute("UPDATE questions SET answer='A', fmt='mcq', verified=1 WHERE chapter_doc=3")  # keys ready: exam needs no LLM
    # cached animation: one concept_media row whose spec already has a rendered mp4
    spec = {"template": "graph", "title": "seed", "expr": "x"}
    try:
        from app import animate
        cached = animate.path_for(animate.infer_template(spec))
        cached.parent.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(b"\x00\x00\x00\x18ftypmp42seed")
        con.execute("INSERT INTO concept_media(doc_id,spec) VALUES(3,?)", (json.dumps(spec),))
    except Exception:
        pass
    con.commit()
    con.close()


_needs_seed = not _real_db.exists()
if _real_db.exists():  # a real but empty database (fresh first boot) needs the seed too
    try:
        _c = sqlite3.connect(_db)
        _needs_seed = _c.execute("SELECT COUNT(*) FROM documents").fetchone()[0] == 0
        _c.close()
    except Exception:
        _needs_seed = True
if _needs_seed:  # fresh clone or empty database: initialize every module's schema in the temp database
    from app import exam, insights, profile, review, sources, style  # noqa: E402,F401
    for m in (tutor, teacher, agent, curriculum, sources, ledger, exam, profile, style, review, insights):
        try:
            m.db()
        except Exception:
            pass
    _seed_fresh_clone()




BINOMIAL = 3  # module doc used by the tests


class FakeLLM:
    def __init__(self):
        self.reply = ""          # streamed teacher text
        self.json = []           # queue of objects returned by ask(schema=...)
        self.prompts = []
        self.agent_out = {}      # file name -> object the fake agent writes into its folder (nothing = it fails)
        self.agent_runs = []     # (folder, brief) of every agent run

    async def run_agent(self, ws, prompt, on_step, *, model="balanced", minutes=45):
        self.agent_runs.append((ws, prompt))
        on_step("Reading module.md")
        for name, obj in self.agent_out.items():
            (ws / name).write_text(obj if isinstance(obj, str) else __import__("json").dumps(obj))

    async def ask(self, prompt, *, schema=None, model="balanced", timeout=300):
        self.prompts.append(prompt)
        if schema:
            if not self.json:
                raise llm.LLMError("no fake JSON queued")
            j = self.json.pop(0)
            return j(prompt) if callable(j) else j
        return "ok"

    async def stream(self, prompt, *, model="balanced", timeout=300, images=None):
        self.prompts.append(prompt)
        for i in range(0, len(self.reply), 40):
            yield self.reply[i:i + 40]


@pytest.fixture
def fake_llm(monkeypatch):
    f = FakeLLM()
    monkeypatch.setattr(llm, "ask", f.ask)
    monkeypatch.setattr(llm, "stream", f.stream)
    monkeypatch.setattr(agent, "run_agent", f.run_agent)  # never start a real agent in tests
    monkeypatch.setattr(agent, "JOBS", _tmp / "agent")
    monkeypatch.setattr(curriculum, "ensure_built", lambda doc_id: [])  # no background builds in tests
    monkeypatch.setattr(tutor, "ensure_ocr_bg", lambda *a, **k: None)
    return f


@pytest.fixture
def db():
    return ledger.db()


@pytest.fixture
def fresh_chapter(db):
    """A brand-new chapter (module + CTS sheet) that has never been seen, with two concepts mapped."""
    cur = db.execute("INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
                     (os.urandom(8).hex(), "test module.pdf", "/nonexistent.pdf", "module", "Maths", "Test Chapter", 4))
    mod = cur.lastrowid
    cts = db.execute("INSERT INTO documents(sha,name,path,kind,subject,chapter,pages) VALUES(?,?,?,?,?,?,?)",
                     (os.urandom(8).hex(), "test cts.pdf", "/nonexistent.pdf", "cts", "Maths", "Test Chapter", 2)).lastrowid
    for n in range(1, 5):
        db.execute("INSERT INTO pages(doc_id,n,text,clean) VALUES(?,?,?,?)", (mod, n, f"page {n}", f"Module page {n} text"))
    for i, (name, a, b) in enumerate([("Alpha", 1, 2), ("Beta", 3, 4)]):
        db.execute("INSERT INTO concepts(doc_id,idx,name,page_from,page_to,prereqs,weight,traps) VALUES(?,?,?,?,?,?,?,?)",
                   (mod, i, name, a, b, "[]", "medium", "[]"))
    db.execute("INSERT INTO built(doc_id,what,pages,ts) VALUES(?,?,?,0)", (mod, "map", 4))
    q1 = db.execute("INSERT INTO questions(doc_id,chapter_doc,page,label,text,options,concept,difficulty) "
                    "VALUES(?,?,1,'1','Uses alpha only','[]','Alpha',1)", (cts, mod)).lastrowid
    q2 = db.execute("INSERT INTO questions(doc_id,chapter_doc,page,label,text,options,concept,difficulty) "
                    "VALUES(?,?,1,'2','Needs alpha and beta','[\"(A) 1\",\"(B) 2\"]','Alpha',2)", (cts, mod)).lastrowid
    db.commit()
    return {"mod": mod, "cts": cts, "q1": q1, "q2": q2}
