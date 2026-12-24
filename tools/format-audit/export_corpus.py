"""Export every teacher message and document to data/format-corpus.json (git-ignored: it is your chat) so that
`npm test` can render them all and fail on any formula error. Rerun after studying: python export_corpus.py"""
import json
import sqlite3
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
con = sqlite3.connect(sys.argv[1] if len(sys.argv) > 1 else root / "data" / "tutor.db")
items = [{"id": f"msg{i}", "doc": d, "text": t} for i, d, t in
         con.execute("SELECT id, doc_id, text FROM messages WHERE role='tutor' AND kind='turn' ORDER BY id")]
items += [{"id": f"sheet{i}", "doc": d, "text": t} for i, d, t in
          con.execute("SELECT id, doc_id, markdown FROM sheets WHERE kind NOT IN ('flashcards','quiz','mindmap')")]
out = root / "data" / "format-corpus.json"
out.write_text(json.dumps(items))
print(f"{len(items)} items -> {out}")
