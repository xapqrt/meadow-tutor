"""OCR heats the Mac: it never starts on a document until the student says yes, and stops when they say no."""
from app import fastocr, library, tutor

from pathlib import Path

BINOMIAL = 3


def test_no_ocr_without_a_yes(monkeypatch):
    started = []
    monkeypatch.setattr(fastocr, "start", lambda d: started.append(d))
    monkeypatch.setattr(tutor, "stop_ocr", lambda d: None)
    con = library.db()
    con.execute("UPDATE documents SET ocr=NULL WHERE id=?", (BINOMIAL,)); con.commit()
    tutor.start_background_ocr(BINOMIAL)
    assert started == [] and tutor.ocr_progress(BINOMIAL)["choice"] is None
    tutor.set_ocr(BINOMIAL, False)
    tutor.start_background_ocr(BINOMIAL)
    assert started == [] and tutor.ocr_progress(BINOMIAL)["choice"] == "no"
    tutor.set_ocr(BINOMIAL, True)
    assert started == [BINOMIAL] and tutor.ocr_progress(BINOMIAL)["choice"] == "yes"


def test_quality_worker_only_reads_documents_with_a_yes():
    assert "d.ocr='yes'" in tutor._UPGRADABLE
    from app import cloudocr
    assert "d.ocr = 'yes'" in cloudocr.NEXT


def test_reply_is_cut_back_into_pages():
    from app import cloudocr
    reply = "=== PAGE 1 ===\nfirst $K_c$\n\n=== PAGE 3 ===\nthird"
    assert cloudocr.split_pages(reply, 3) == ["first $K_c$", "", "third"]
