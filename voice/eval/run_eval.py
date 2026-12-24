"""Evaluate JEE Tutor's exact STT path (voice/server.py) on voice/eval/sentences.tsv.

Reports:
- WER (normalising case/punctuation and treating common romanization variants as equal)
- JEE-term accuracy
- Hindi-word accuracy
- Avg latency per final (ms), avg post-processing overhead (ms), peak RSS (MB)
- Per-category and per-voice breakdowns

Also provides `--record` to capture 10 real student utterances from the microphone.
"""
from __future__ import annotations

import argparse
import csv
import json
import resource
import subprocess
import sys
import time
import wave
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
VOICE_DIR = HERE.parent
if str(VOICE_DIR) not in sys.path:
    sys.path.insert(0, str(VOICE_DIR))

import server  # noqa: E402

TSV_PATH = HERE / "sentences.tsv"
WAV_DIR = HERE / "wavs"
RESULTS_DIR = HERE / "results"

# Romanization equivalence classes for fair WER / Hindi-word scoring.
_NORM_MAP = {
    "nahin": "nahi",
    "nhi": "nahi",
    "he": "hai",
    "me": "mein",
    "main": "mein",
    "samaj": "samajh",
    "kia": "kya",
    "kyu": "kyun",
    "fir": "phir",
    "thik": "theek",
    "accha": "achha",
    "yeh": "ye",
    "woh": "wo",
    "toh": "to",
    "ha": "haan",
    "kare": "karein",
    "vaala": "wala",
    "vala": "wala",
    "lechatelier": "le chatelier",
    "van'thoff": "van't hoff",
    "vant": "van't",
    "chatelier's": "chatelier",
    "principals": "principle",
}


def norm_tokens(text: str) -> list[str]:
    """Lowercase, strip punctuation (keep apostrophes inside words), apply romanization map."""
    import re
    s = (text or "").lower()
    # Replace symbols/hyphens with spaces so "delta-n" -> "delta n", "NH₃" -> "nh3"
    s = s.replace("₃", "3").replace("₂", "2").replace("₄", "4")
    s = s.replace("’", "'").replace("‘", "'")
    s = s.replace("-", " ").replace("–", " ").replace("—", " ")
    # Keep letters, digits, spaces, and apostrophes
    s = re.sub(r"[^a-z0-9'\s]", " ", s)
    raw_toks = [t.strip("'") for t in s.split() if t.strip("'")]
    out: list[str] = []
    for t in raw_toks:
        mapped = _NORM_MAP.get(t, t)
        if " " in mapped:
            out.extend(mapped.split())
        else:
            out.append(mapped)
    return out


def word_edit_distance(ref: list[str], hyp: list[str]) -> int:
    n, m = len(ref), len(hyp)
    if n == 0:
        return m
    if m == 0:
        return n
    prev = list(range(m + 1))
    for i in range(1, n + 1):
        curr = [i] + [0] * m
        ri = ref[i - 1]
        for j in range(1, m + 1):
            cost = 0 if ri == hyp[j - 1] else 1
            curr[j] = min(
                prev[j] + 1,
                curr[j - 1] + 1,
                prev[j - 1] + cost,
            )
        prev = curr
    return prev[m]


def contains_phrase(haystack: list[str], needle: list[str]) -> bool:
    if not needle:
        return True
    k = len(needle)
    for i in range(len(haystack) - k + 1):
        if haystack[i:i + k] == needle:
            return True
    return False


def read_wav_pcm16(path: Path) -> bytes:
    with wave.open(str(path), "rb") as wf:
        if wf.getnchannels() != 1 or wf.getsampwidth() != 2 or wf.getframerate() != 16000:
            raise ValueError(f"{path}: expected 16 kHz mono PCM16, got {wf.getnchannels()}ch {wf.getsampwidth()*8}b {wf.getframerate()}Hz")
        return wf.readframes(wf.getnframes())


def peak_rss_mb() -> float:
    ru = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return round(ru / (1024 * 1024), 1) if sys.platform == "darwin" else round(ru / 1024, 1)


def load_doc_terms(doc_id: int) -> list[str]:
    """Load chapter terms from data/tutor.db read-only using the backend extractor."""
    import sqlite3
    db_path = VOICE_DIR.parent / "data" / "tutor.db"
    if not db_path.exists():
        return []
    backend_dir = VOICE_DIR.parent / "backend"
    backend_py = backend_dir / ".venv" / "bin" / "python"
    if backend_py.exists():
        try:
            code = (
                "import json, sys; from pathlib import Path; "
                f"sys.path.insert(0, {str(backend_dir)!r}); "
                "from app import voicelive; "
                f"print(json.dumps(voicelive.extract_chapter_terms({int(doc_id)}, db_path=Path({str(db_path)!r}))))"
            )
            out = subprocess.check_output([str(backend_py), "-c", code], text=True, timeout=10)
            data = json.loads(out.strip().splitlines()[-1])
            if isinstance(data, list):
                return [str(x) for x in data]
        except Exception:
            pass
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        rows = con.execute("SELECT name FROM concepts WHERE doc_id=? ORDER BY idx", (doc_id,)).fetchall()
        return [r[0] for r in rows if r[0]]
    finally:
        con.close()


def record_user_lines(n_lines: int = 10, seconds: float = 6.0) -> None:
    """Record real student utterances from the default mic using ffmpeg (avfoundation)."""
    rows = list(csv.DictReader(TSV_PATH.open(encoding="utf-8"), delimiter="\t"))
    picks = [r for r in rows if r["id"] in {
        "h01", "h02", "h03", "h04", "h05", "h07", "h11", "e01", "e03", "c02"
    }][:n_lines]
    out_dir = WAV_DIR / "user"
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Recording {len(picks)} lines ({seconds:.0f}s max each; press Ctrl+C early to stop a line).")
    print("Requires ffmpeg with macOS microphone permission.")
    for idx, row in enumerate(picks, 1):
        print(f"\n[{idx}/{len(picks)}] Read aloud: {row['text']}")
        input("Press Enter when ready to record...")
        out_wav = out_dir / f"{row['id']}.wav"
        cmd = [
            "ffmpeg", "-y", "-f", "avfoundation", "-i", ":0",
            "-ar", "16000", "-ac", "1", "-acodec", "pcm_s16le",
            "-t", str(seconds), str(out_wav),
        ]
        try:
            subprocess.run(cmd, check=True)
        except KeyboardInterrupt:
            print("(stopped early)")
        print(f"Saved {out_wav}")
    print("\nDone! Re-run eval on your real recordings with:")
    print("  voice/.venv/bin/python voice/eval/run_eval.py --voices user")


def run_eval(args: argparse.Namespace) -> dict[str, Any]:
    rows = list(csv.DictReader(Path(args.tsv).open(encoding="utf-8"), delimiter="\t"))
    if args.category:
        cats = {c.strip() for c in args.category.split(",")}
        rows = [r for r in rows if r["category"] in cats]
    if args.ids:
        want = {i.strip() for i in args.ids.split(",")}
        rows = [r for r in rows if r["id"] in want]

    wav_root = Path(args.wav_dir)
    if args.voices:
        voices = [v.strip() for v in args.voices.split(",") if v.strip()]
    else:
        voices = sorted(p.name for p in wav_root.iterdir() if p.is_dir())

    # Optional chapter context
    ctx_terms: list[str] = []
    if args.doc is not None:
        ctx_terms = load_doc_terms(args.doc)
    if args.extra_terms:
        ctx_terms.extend([t.strip() for t in args.extra_terms.split(",") if t.strip()])

    # Optional decoding overrides for step-2 ablations
    decode_kw: dict[str, Any] = {}
    if args.language is not None:
        decode_kw["language"] = None if args.language == "auto" else args.language
    if args.temperature is not None:
        if "," in args.temperature:
            decode_kw["temperature"] = tuple(float(x) for x in args.temperature.split(","))
        else:
            decode_kw["temperature"] = float(args.temperature)
    if args.initial_prompt is not None:
        decode_kw["initial_prompt"] = args.initial_prompt
    if args.no_context:
        decode_kw["use_context"] = False
    if args.no_post_correct:
        decode_kw["post_correct"] = False
    else:
        decode_kw["post_correct"] = True
    if args.no_bigram:
        decode_kw["use_bigram"] = False
    if ctx_terms:
        decode_kw["context_terms"] = ctx_terms
    if args.lang_hint:
        decode_kw["lang_hint"] = args.lang_hint

    # Filter supported kwargs dynamically so baseline server.py works unmodified
    import inspect
    sig = inspect.signature(server.engine.transcribe_sync)
    has_varkw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
    filtered_kw = {
        k: v for k, v in decode_kw.items()
        if has_varkw or k in sig.parameters
    }

    # Warm up model once so latency excludes cold load
    server.engine.warm_stt_sync()

    items: list[dict[str, Any]] = []
    tot_err = 0
    tot_ref = 0
    tot_jee_ok = 0
    tot_jee_n = 0
    tot_hi_ok = 0
    tot_hi_n = 0
    latencies: list[float] = []
    pp_latencies: list[float] = []

    by_voice: dict[str, dict[str, Any]] = defaultdict(lambda: {
        "err": 0, "ref": 0, "jee_ok": 0, "jee_n": 0, "hi_ok": 0, "hi_n": 0, "ms": [],
    })
    by_cat: dict[str, dict[str, Any]] = defaultdict(lambda: {
        "err": 0, "ref": 0, "jee_ok": 0, "jee_n": 0, "hi_ok": 0, "hi_n": 0, "ms": [],
    })

    for vname in voices:
        for row in rows:
            wav_path = wav_root / vname / f"{row['id']}.wav"
            if not wav_path.exists():
                continue
            pcm = read_wav_pcm16(wav_path)
            t0 = time.perf_counter()
            res = server.engine.transcribe_sync(pcm, word_timestamps=True, **filtered_kw)
            dt_ms = (time.perf_counter() - t0) * 1000.0
            pp_ms = float(res.get("post_correct_ms", 0.0) or 0.0)

            hyp_text = (res.get("text") or "").strip()
            ref_text = row["text"].strip()
            ref_toks = norm_tokens(ref_text)
            hyp_toks = norm_tokens(hyp_text)
            err = word_edit_distance(ref_toks, hyp_toks)

            jee_list = [t.strip() for t in (row.get("jee_terms") or "").split(",") if t.strip()]
            hi_list = [t.strip() for t in (row.get("hindi_words") or "").split(",") if t.strip()]

            jee_miss = []
            for term in jee_list:
                if contains_phrase(hyp_toks, norm_tokens(term)):
                    tot_jee_ok += 1
                    by_voice[vname]["jee_ok"] += 1
                    by_cat[row["category"]]["jee_ok"] += 1
                else:
                    jee_miss.append(term)
                tot_jee_n += 1
                by_voice[vname]["jee_n"] += 1
                by_cat[row["category"]]["jee_n"] += 1

            hi_miss = []
            for hw in hi_list:
                if contains_phrase(hyp_toks, norm_tokens(hw)):
                    tot_hi_ok += 1
                    by_voice[vname]["hi_ok"] += 1
                    by_cat[row["category"]]["hi_ok"] += 1
                else:
                    hi_miss.append(hw)
                tot_hi_n += 1
                by_voice[vname]["hi_n"] += 1
                by_cat[row["category"]]["hi_n"] += 1

            tot_err += err
            tot_ref += len(ref_toks)
            latencies.append(dt_ms)
            pp_latencies.append(pp_ms)

            for bucket in (by_voice[vname], by_cat[row["category"]]):
                bucket["err"] += err
                bucket["ref"] += len(ref_toks)
                bucket["ms"].append(dt_ms)

            items.append({
                "voice": vname,
                "id": row["id"],
                "category": row["category"],
                "ref": ref_text,
                "hyp": hyp_text,
                "raw": res.get("raw_text", ""),
                "wer": round(err / max(1, len(ref_toks)), 3),
                "err": err,
                "ref_len": len(ref_toks),
                "jee_miss": jee_miss,
                "hi_miss": hi_miss,
                "ms": round(dt_ms, 1),
                "pp_ms": round(pp_ms, 2),
                "duration_s": res.get("duration_s", 0.0),
                "corrections": res.get("corrections", []),
            })

    def _summarize(b: dict[str, Any]) -> dict[str, Any]:
        return {
            "wer_pct": round(100.0 * b["err"] / max(1, b["ref"]), 2),
            "jee_acc_pct": round(100.0 * b["jee_ok"] / max(1, b["jee_n"]), 2) if b["jee_n"] else None,
            "hi_acc_pct": round(100.0 * b["hi_ok"] / max(1, b["hi_n"]), 2) if b["hi_n"] else None,
            "avg_ms": round(float(np.mean(b["ms"])), 1) if b["ms"] else 0.0,
            "n": len(b["ms"]),
            "err": b["err"],
            "ref": b["ref"],
            "jee_ok": b["jee_ok"],
            "jee_n": b["jee_n"],
            "hi_ok": b["hi_ok"],
            "hi_n": b["hi_n"],
        }

    # Indian voices only (excluding US English control voice Samantha)
    ind_items = [it for it in items if it["voice"] != "Samantha"]
    ind_summary = None
    if ind_items and len(ind_items) != len(items):
        ie = sum(it["err"] for it in ind_items)
        ir = sum(it["ref_len"] for it in ind_items)
        # Recompute from by_voice excluding Samantha
        ij_ok = sum(v["jee_ok"] for k, v in by_voice.items() if k != "Samantha")
        ij_n = sum(v["jee_n"] for k, v in by_voice.items() if k != "Samantha")
        ih_ok = sum(v["hi_ok"] for k, v in by_voice.items() if k != "Samantha")
        ih_n = sum(v["hi_n"] for k, v in by_voice.items() if k != "Samantha")
        ind_summary = {
            "wer_pct": round(100.0 * ie / max(1, ir), 2),
            "jee_acc_pct": round(100.0 * ij_ok / max(1, ij_n), 2) if ij_n else None,
            "hi_acc_pct": round(100.0 * ih_ok / max(1, ih_n), 2) if ih_n else None,
            "n_clips": len(ind_items),
        }

    summary = {
        "label": args.label,
        "voices": voices,
        "n_clips": len(items),
        "wer_pct": round(100.0 * tot_err / max(1, tot_ref), 2),
        "err": tot_err,
        "ref_words": tot_ref,
        "jee_acc_pct": round(100.0 * tot_jee_ok / max(1, tot_jee_n), 2) if tot_jee_n else None,
        "jee_ok": tot_jee_ok,
        "jee_n": tot_jee_n,
        "hi_acc_pct": round(100.0 * tot_hi_ok / max(1, tot_hi_n), 2) if tot_hi_n else None,
        "hi_ok": tot_hi_ok,
        "hi_n": tot_hi_n,
        "indian_only": ind_summary,
        "avg_ms": round(float(np.mean(latencies)), 1) if latencies else 0.0,
        "avg_pp_ms": round(float(np.mean(pp_latencies)), 2) if pp_latencies else 0.0,
        "peak_rss_mb": peak_rss_mb(),
        "config": {k: str(v) for k, v in filtered_kw.items() if k != "context_terms"},
        "n_context_terms": len(ctx_terms),
        "by_voice": {k: _summarize(v) for k, v in sorted(by_voice.items())},
        "by_category": {k: _summarize(v) for k, v in sorted(by_cat.items())},
        "items": items,
    }

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    out_file = RESULTS_DIR / f"{args.label}.json"
    out_file.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    # Pretty console summary
    print(f"\n=== {args.label} ({len(items)} clips, voices={voices}) ===")
    print(
        f"WER: {summary['wer_pct']:.2f}% ({tot_err}/{tot_ref}) | "
        f"JEE terms: {summary['jee_acc_pct']}% ({tot_jee_ok}/{tot_jee_n}) | "
        f"Hindi words: {summary['hi_acc_pct']}% ({tot_hi_ok}/{tot_hi_n})"
    )
    if summary["indian_only"]:
        io = summary["indian_only"]
        print(
            f"Indian voices only (n={io['n_clips']}): WER={io['wer_pct']:.2f}% | "
            f"JEE={io['jee_acc_pct']}% | HI={io['hi_acc_pct']}%"
        )
    print(
        f"Avg latency: {summary['avg_ms']:.1f} ms | "
        f"Post-correct: {summary['avg_pp_ms']:.2f} ms | "
        f"Peak RSS: {summary['peak_rss_mb']:.1f} MB"
    )
    print("\nBy category:")
    for k, v in summary["by_category"].items():
        print(f"  {k:10s} WER={v['wer_pct']:5.2f}%  JEE={str(v['jee_acc_pct']):>6s}%  HI={str(v['hi_acc_pct']):>6s}%  avg={v['avg_ms']:6.1f}ms  (n={v['n']})")
    print("\nBy voice:")
    for k, v in summary["by_voice"].items():
        print(f"  {k:10s} WER={v['wer_pct']:5.2f}%  JEE={str(v['jee_acc_pct']):>6s}%  HI={str(v['hi_acc_pct']):>6s}%  avg={v['avg_ms']:6.1f}ms  (n={v['n']})")

    worst = sorted([it for it in items if it["err"] > 0], key=lambda x: (-x["wer"], -x["err"]))[:args.show_errors]
    if worst:
        print(f"\nSample errors (top {len(worst)}):")
        for it in worst:
            print(f"  [{it['voice']}/{it['id']}] WER={it['wer']:.2f} jee_miss={it['jee_miss']} hi_miss={it['hi_miss']}")
            print(f"    ref: {it['ref']}")
            print(f"    hyp: {it['hyp']}")
    print(f"\nSaved full results to {out_file}")
    return summary


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--label", default="baseline")
    p.add_argument("--tsv", default=str(TSV_PATH))
    p.add_argument("--wav-dir", default=str(WAV_DIR))
    p.add_argument("--voices", default=None, help="Comma-separated voice dirs (default: all)")
    p.add_argument("--category", default=None, help="Filter categories (comma-separated)")
    p.add_argument("--ids", default=None, help="Filter utterance ids (comma-separated)")
    p.add_argument("--doc", type=int, default=None, help="Load chapter terms from data/tutor.db doc_id")
    p.add_argument("--extra-terms", default=None, help="Extra comma-separated chapter terms")
    p.add_argument("--language", default=None, help="auto | en | hi")
    p.add_argument("--lang-hint", default=None)
    p.add_argument("--temperature", default=None, help="e.g. 0.0 or 0.0,0.2")
    p.add_argument("--initial-prompt", default=None)
    p.add_argument("--no-context", action="store_true")
    p.add_argument("--no-post-correct", action="store_true")
    p.add_argument("--no-bigram", action="store_true")
    p.add_argument("--show-errors", type=int, default=12)
    p.add_argument("--record", action="store_true", help="Record 10 real lines from mic")
    p.add_argument("--record-seconds", type=float, default=6.0)
    args = p.parse_args()

    if args.record:
        record_user_lines(seconds=args.record_seconds)
        return
    run_eval(args)


if __name__ == "__main__":
    main()
