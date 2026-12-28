import os, re, pathlib
README = pathlib.Path(__file__).resolve().parents[2] / "README.md"
def test_readme_media_paths_exist():
    text = README.read_text(encoding="utf-8")
    refs = re.findall(r"\(([./a-zA-Z0-9_-]+\.(?:gif|png|mp4|webm))\)", text)
    assert refs, "README references no media files"
    missing = [r for r in refs if not (README.parent / r).exists()]
    assert not missing, "README references missing media files: %s" % missing
