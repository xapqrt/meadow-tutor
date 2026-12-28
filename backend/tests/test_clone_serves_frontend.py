"""Guard for the stranger's first run: a fresh clone must serve the full app.

The 1015 fire (Dec 28) found a fresh clone booting a shell whose main bundle
404'd, because the built frontend was gitignored with only stale chunks
committed. This test asserts the served index, its main JS chunk and the
countdown API all return 200, so a blank-page clone can never merge silently.
"""
import re

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_index_serves():
    r = client.get("/")
    assert r.status_code == 200
    assert b"<div id=\"root\"" in r.content or b"id='root'" in r.content


def test_referenced_assets_serve():
    r = client.get("/")
    assert r.status_code == 200
    srcs = re.findall(rb"/assets/[A-Za-z0-9._-]+\.(?:js|css)", r.content)
    assert srcs, "index must reference at least one asset"
    for src in srcs[:8]:
        a = client.get(src.decode())
        assert a.status_code == 200, f"asset {src!r} missing from the repo"


def test_countdown_api_serves():
    r = client.get("/api/sarvam/countdown")
    assert r.status_code == 200
