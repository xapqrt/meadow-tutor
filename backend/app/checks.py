"""Checks for what a background agent hands back. Standalone (json + sys only): the same file is copied into the
agent's folder so it can run `python check.py` and fix its own work, and the server runs it again before saving.

    python check.py plan    -> checks plan.json   (concept map + ideas + what each CTS question needs)
    python check.py needs   -> checks needs.json  (what each CTS question needs, using existing idea ids)
    python check.py keys    -> checks keys.json   (answer keys)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path


def _str(x) -> bool:
    return isinstance(x, str) and x.strip() != ""


def _int(x) -> bool:
    return isinstance(x, int) and not isinstance(x, bool)


def plan(data, pages: int, qids: list[int]) -> list[str]:
    """Problems with a chapter plan (empty list = good)."""
    bad: list[str] = []
    cs = data.get("concepts") if isinstance(data, dict) else None
    if not isinstance(cs, list) or not 3 <= len(cs) <= 30:
        return ["`concepts` must be a list of 3-30 concepts"]
    names, keys = set(), set()
    for i, c in enumerate(cs):
        where = f"concept {i + 1}"
        if not isinstance(c, dict) or not _str(c.get("name")):
            bad.append(f"{where}: needs a `name`")
            continue
        n = c["name"].strip()
        where = f"concept '{n}'"
        if n.lower() in names:
            bad.append(f"{where}: duplicate name")
        names.add(n.lower())
        a, b = c.get("page_from"), c.get("page_to")
        if not (_int(a) and _int(b) and 1 <= a <= b <= pages):
            bad.append(f"{where}: page_from/page_to must be integers with 1 <= page_from <= page_to <= {pages}")
        if c.get("weight") not in ("high", "medium", "low"):
            bad.append(f"{where}: weight must be high, medium or low")
        for f in ("prereqs", "traps"):
            if not isinstance(c.get(f, []), list) or not all(_str(x) for x in c.get(f, [])):
                bad.append(f"{where}: `{f}` must be a list of strings")
        ideas = c.get("ideas")
        if not isinstance(ideas, list) or not 1 <= len(ideas) <= 10:
            bad.append(f"{where}: needs 1-10 `ideas`")
            continue
        for it in ideas:
            if not isinstance(it, dict) or not _str(it.get("key")) or not _str(it.get("name")) or not _str(it.get("statement")):
                bad.append(f"{where}: every idea needs `key`, `name` and `statement`")
                continue
            if it["key"] in keys:
                bad.append(f"{where}: idea key {it['key']} used twice (keys must be unique across the whole plan)")
            keys.add(it["key"])
            if "page" in it and it["page"] is not None and not (_int(it["page"]) and 1 <= it["page"] <= pages):
                bad.append(f"{where}: idea {it['key']} page must be 1-{pages}")
    seen = set()
    for q in data.get("questions") or []:
        if not isinstance(q, dict) or not _int(q.get("id")):
            bad.append("every entry in `questions` needs an integer `id`")
            continue
        w = f"question id {q['id']}"
        if q["id"] not in qids:
            bad.append(f"{w}: not in cts_questions.json")
        if q["id"] in seen:
            bad.append(f"{w}: listed twice")
        seen.add(q["id"])
        if not _str(q.get("concept")) or q["concept"].strip().lower() not in names:
            bad.append(f"{w}: `concept` must be one of the concept names exactly")
        nd = q.get("needs")
        if not isinstance(nd, list) or not nd:
            bad.append(f"{w}: `needs` must list at least one idea key")
        else:
            bad += [f"{w}: unknown idea key {k}" for k in nd if k not in keys]
    missing = [i for i in qids if i not in seen]
    if missing:
        bad.append(f"these question ids are missing from `questions`: {missing[:40]}{' …' if len(missing) > 40 else ''}")
    if "style" in data and not _str(data["style"]):
        bad.append("`style` must be a short text (the chapter's notation and answer format)")
    return bad


def needs(data, idea_ids: list[int], qids: list[int]) -> list[str]:
    bad: list[str] = []
    qs = data.get("questions") if isinstance(data, dict) else None
    if not isinstance(qs, list):
        return ["`questions` must be a list"]
    seen = set()
    for q in qs:
        if not isinstance(q, dict) or not _int(q.get("id")) or q["id"] not in qids:
            bad.append(f"unknown or missing question id: {q.get('id') if isinstance(q, dict) else q}")
            continue
        seen.add(q["id"])
        nd = q.get("needs")
        if not isinstance(nd, list) or not nd or not all(_int(x) and x in idea_ids for x in nd):
            bad.append(f"question id {q['id']}: `needs` must list idea ids from ideas.json")
    missing = [i for i in qids if i not in seen]
    if missing:
        bad.append(f"these question ids are missing: {missing[:40]}")
    return bad


def keys(data, qids: list[int]) -> list[str]:
    bad: list[str] = []
    ks = data.get("keys") if isinstance(data, dict) else None
    if not isinstance(ks, list) or not ks:
        return ["`keys` must be a non-empty list"]
    for k in ks:
        if not isinstance(k, dict) or k.get("id") not in qids:
            bad.append(f"unknown question id: {k.get('id') if isinstance(k, dict) else k}")
            continue
        w = f"question id {k['id']}"
        if k.get("format") not in ("mcq", "integer", "numeric"):
            bad.append(f"{w}: format must be mcq, integer or numeric")
        if not _str(str(k.get("answer", ""))):
            bad.append(f"{w}: needs an `answer`")
        elif k.get("format") == "mcq" and not all(ch in "ABCD" for ch in str(k["answer"]).replace(",", "").replace(" ", "")):
            bad.append(f"{w}: an mcq answer is the option letter(s) A-D")
        if not _str(k.get("explain")):
            bad.append(f"{w}: needs `explain`")
        if k.get("source") not in ("solutions", "solved"):
            bad.append(f"{w}: source must be 'solutions' or 'solved'")
    return bad


if __name__ == "__main__":  # run by the agent inside its folder
    what = sys.argv[1] if len(sys.argv) > 1 else "plan"
    meta = json.loads(Path("check_info.json").read_text())
    try:
        data = json.loads(Path(f"{what}.json").read_text())
    except FileNotFoundError:
        sys.exit(f"{what}.json does not exist yet")
    except json.JSONDecodeError as e:
        sys.exit(f"{what}.json is not valid JSON: {e}")
    if what == "plan":
        problems = plan(data, meta["pages"], meta["qids"])
    elif what == "needs":
        problems = needs(data, meta["idea_ids"], meta["qids"])
    else:
        problems = keys(data, meta["qids"])
    if problems:
        print(f"{len(problems)} problem(s):\n- " + "\n- ".join(problems[:60]))
        sys.exit(1)
    print("OK")
