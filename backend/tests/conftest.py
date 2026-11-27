"""Every test runs on a throwaway copy of the real database, with Gemini replaced by a fake.

The copy is made before the app is imported (the DB path is read at import time), so nothing here can touch
data/tutor.db. Tests that want a model reply set `fake_llm.reply` / `fake_llm.json`.
"""
import os
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
_tmp = Path(tempfile.mkdtemp(prefix="jee-test-"))
_db = _tmp / "tutor.db"
src = sqlite3.connect(ROOT / "data" / "tutor.db")
dst = sqlite3.connect(_db)
src.backup(dst)  # consistent copy even while the real server is writing
src.close(); dst.close()
os.environ["JEE_DB"] = str(_db)
sys.path.insert(0, str(ROOT / "backend"))

from app import agent, curriculum, ledger, llm, teacher, tutor  # noqa: E402
from app import fastocr  # noqa: E402

# tests never start real OCR (Apple Vision or the 1 GB PaddleOCR model) against the copied database
tutor.kick_quality = lambda: None
fastocr.start = lambda doc_id: None
fastocr.read_now = lambda doc_id: 0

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
