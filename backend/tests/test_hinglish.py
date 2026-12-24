from app.hinglish import hinglishify, is_hinglish, lexicon

MOCK_LINE = "Namaste! Aaj ke 5 minute, chalo shuru karein."


def test_word_swap_with_case():
    out = hinglishify("Remember the answer.")
    assert "Yaad rakho" in out
    assert "jawaab" in out


def test_phrase_wins_over_words():
    out = hinglishify("Let's start with question 1")
    assert out.startswith("Chalo shuru karein")
    assert "sawaal 1" in out


def test_mock_line_is_idempotent():
    assert hinglishify(MOCK_LINE) == MOCK_LINE


def test_idempotent_on_output():
    once = hinglishify("Remember question 3. Do not forget the answer.")
    assert hinglishify(once) == once


def test_noop_and_empty():
    assert hinglishify("") == ""
    assert hinglishify("Chapter 3 derivative rules") == "Chapter 3 derivative rules"


def test_is_hinglish():
    assert is_hinglish(MOCK_LINE)
    assert not is_hinglish("This is plain English narration text.")
    assert not is_hinglish("")


def test_lexicon_roundtrip():
    lex = lexicon()
    assert "sawaal" in lex["words"].values()
    assert any("chalo" in r for _, r in lex["phrases"])
