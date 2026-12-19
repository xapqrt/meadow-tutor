"""Generate 16 kHz PCM16 mono WAVs for voice/eval/sentences.tsv using macOS voices."""
from __future__ import annotations

import csv
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
TSV_PATH = HERE / "sentences.tsv"
WAV_DIR = HERE / "wavs"

# Indian voices available on this macOS machine + one US English control voice.
# Note: Lekha is hi_IN (native Hindi), so it receives `tts_hi` (Devanagari for Hindi words).
VOICES = [
    ("Rishi", "en_IN", "text"),
    ("Aman", "en_IN", "text"),
    ("Tara", "en_IN", "text"),
    ("Lekha", "hi_IN", "tts_hi"),
    ("Samantha", "en_US", "text"),
]


def available_voices() -> set[str]:
    out = subprocess.check_output(["say", "-v", "?"], text=True)
    names: set[str] = set()
    for line in out.splitlines():
        if not line.strip():
            continue
        # First column up to locale or '('
        name = line.split()[0].strip()
        names.add(name)
    return names


def generate(voices: list[tuple[str, str, str]] | None = None) -> int:
    avail = available_voices()
    use = [v for v in (voices or VOICES) if v[0] in avail]
    WAV_DIR.mkdir(parents=True, exist_ok=True)
    rows = list(csv.DictReader(TSV_PATH.open(encoding="utf-8"), delimiter="\t"))
    count = 0
    with tempfile.TemporaryDirectory() as td:
        for vname, _locale, col in use:
            vdir = WAV_DIR / vname
            vdir.mkdir(parents=True, exist_ok=True)
            for row in rows:
                uid = row["id"]
                text = (row.get(col) or row["text"]).strip()
                out_wav = vdir / f"{uid}.wav"
                aiff = Path(td) / f"{vname}_{uid}.aiff"
                subprocess.run(["say", "-v", vname, "-o", str(aiff), text], check=True)
                subprocess.run(
                    ["afconvert", "-f", "WAVE", "-d", "LEI16@16000", str(aiff), str(out_wav)],
                    check=True,
                )
                count += 1
    print(f"Generated {count} WAV files across {[v[0] for v in use]} in {WAV_DIR}")
    return count


if __name__ == "__main__":
    generate()
