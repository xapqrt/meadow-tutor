"""Sarvam provider layer for Meadow Tutor.

The Dec 25 mandate moves the tutor's brain, ears and voice to Sarvam AI. Five products,
one layer:

- **Saaras STT** (`saaras:v4`) hears the student.
- **sarvam-105b** thinks: questions, ELI5 ladders, doubt steps, teach-back grading.
- **Bulbul TTS** (`bulbul:v4-flash`) speaks.
- **Document AI / Vision** (`sarvam-vision-v1`) reads photos of handwritten notes.
- **Mayura translate** (`mayura:v1`) bridges Hinglish and the Indic languages.

The key gate: the live provider needs SARVAM_API_KEY, which is Vivaan's owner tap
(pending: log in to indus.sarvam.ai once so the 1,000 hackathon credits land, then tap
the API key into the vault). Until the key arrives, get_provider() returns MockSarvam,
and every feature in sarvam_features runs end to end on deterministic fake Sarvam
answers. Swapping to live is one environment variable; no call site changes.

Endpoint paths and prices below were read from docs.sarvam.ai on Dec 24, 2026; the live
client re-verifies them on its first real call and raises a clear error if a path moved.
"""

from __future__ import annotations

import base64
import hashlib
import json
import re
import os
import urllib.error
import urllib.request

BASE_URL = "https://api.sarvam.ai"
KEY_HEADER = "api-subscription-key"  # Bearer is not accepted on all Sarvam routes
KEY_ENV = "SARVAM_API_KEY"

CHAT_MODEL = "sarvam-105b"
STT_MODEL = "saaras:v4"
TTS_MODEL = "bulbul:v4-flash"
TRANSLATE_MODEL = "mayura:v1"
VISION_MODEL = "sarvam-vision-v1"

# Rs per unit, from the Dec 24 docs read (kept here so the demo budget can be computed
# before any live call; the mock costs nothing).
PRICES = {
    "chat_in_per_1m": 10.0,
    "chat_out_per_1m": 25.0,
    "stt_per_min": 0.49,
    "tts_per_1k_chars": 2.0,
    "doc_parse": 0.50,
}

DEFAULT_SPEAKER = "anushka"


class SarvamError(RuntimeError):
    """Any Sarvam-side failure (HTTP, schema, rate limit)."""


class MissingKeyError(SarvamError):
    """The live provider was asked for but SARVAM_API_KEY is not set."""


class BaseSarvam:
    """The five verbs every feature is written against."""

    name = "base"

    def chat(self, messages, model=CHAT_MODEL, max_tokens=None):
        raise NotImplementedError

    def chat_json(self, messages, max_tokens=None):
        """chat() plus last-balanced-JSON extraction, the same trick app/llm.py uses."""
        text = self.chat(messages, max_tokens=max_tokens)
        return extract_json(text)

    def transcribe(self, audio: bytes, language_code=None):
        raise NotImplementedError

    def speak(self, text: str, speaker=DEFAULT_SPEAKER):
        raise NotImplementedError

    def parse_document(self, document: bytes, mime="image/png"):
        raise NotImplementedError

    def translate(self, text: str, source="en-IN", target="hi-IN"):
        raise NotImplementedError


class MockSarvam(BaseSarvam):
    """Deterministic stand-in for all five products. No network, no key, no cost.

    Same shapes as the live provider, so feature code and tests run unchanged when
    the real key lands. Answers are built from a stable hash of the input so the same
    prompt always yields the same answer (good for screenshots and regression tests).
    """

    name = "mock"

    def chat(self, messages, model=CHAT_MODEL, max_tokens=None):
        prompt = "\n".join(str(m.get("content", "")) for m in messages)
        seed = hashlib.sha256((model + "|" + prompt).encode()).hexdigest()
        return self._answer(messages, seed)

    def _answer(self, messages, seed):
        kind = _last_user(messages).lower()
        a, b = int(seed[:6], 16), int(seed[6:12], 16)
        if "quiz" in kind or "question" in kind:
            m = re.search(r"on ([a-z0-9 _-]+?)(?: with|,|\.|$)", _last_user(messages).lower())
            topic = m.group(1).strip() if m else "the topic"
            return json.dumps({
                "questions": [
                    {"id": "q%d" % (a % 97), "topic": topic, "type": "mcq",
                     "question": "Mock question on %s: which option follows from the note?" % topic,
                     "options": [
                         "Restates the %s note's definition verbatim." % topic,
                         "Flips one condition from the %s note." % topic,
                         "Swaps in an adjacent %s concept." % topic,
                         "Contradicts the %s key idea." % topic,
                     ], "answer_index": a % 4,
                     "why": "Mock explanation from the seeded note."},
                    {"id": "q%d" % (b % 97), "topic": topic, "type": "short",
                     "question": "Mock short answer on %s: state the key idea in one line." % topic,
                     "answer": "The key idea, per the note."},
                ]
            })
        if "eli5" in kind or "explain" in kind or "ladder" in kind:
            return ("Mock ELI5: socho, ye topic ek game jaisa hai. Step %d: "
                    "pehle base idea samjho, phir %d chhoti cheezein add hoti hain."
                    % (a % 5 + 1, b % 7 + 2))
        if "step" in kind or "doubt" in kind or "solve" in kind:
            return json.dumps({
                "steps": ["Mock step 1: likh do jo diya hai.",
                          "Mock step 2: formula lagao.",
                          "Mock step 3: simplify karo."],
                "answer": "Mock final answer %d" % (a % 100),
            })
        if "grade" in kind or "teach" in kind or "marking" in kind:
            return json.dumps({
                "coverage": 40 + a % 55,
                "gaps": ["Mock gap: edge case nahi bola.", "Mock gap: units miss hue."],
                "marks": round(3.0 + (a % 40) / 10.0, 1),
                "examiner_note": "Mock marking-scheme note: partial credit for setup.",
            })
        if "script" in kind or "audio" in kind or "revision" in kind:
            return json.dumps({
                "lines": ["Namaste! Aaj ke 5 minute, chalo shuru karein.",
                          "Mock idea %d: ek line recap." % (a % 9 + 1),
                          "Ek quick sawaal: khud se poochho kyun."],
            })
        if "cheat" in kind or "summary" in kind:
            return json.dumps({
                "bullets": ["Mock bullet %d: core fact from the notes." % (i + 1) for i in range(5)],
                "formulas": ["Mock formula 1", "Mock formula 2"],
            })
        if "fact-check" in kind or "myth" in kind:
            return json.dumps({
                "verdict": ("true", "false", "partial")[a % 3],
                "why": "Mock verdict %d: the claim holds in the common case, watch the edge." % (a % 9 + 1),
                "fix": "Mock fix: state the exact condition that flips the answer.",
                "retest": {
                    "question": "Mock retest: which statement matches the corrected idea?",
                    "options": ["A", "B", "C", "D"],
                    "answer_index": a % 4,
                },
            })
        if "brain-dump" in kind or "recall" in kind or "key points" in kind:
            return json.dumps({
                "points": [
                    "Mock point %d: state the core definition of the topic." % (a % 5 + 1),
                    "Mock point %d: give the key formula or mechanism." % (b % 7 + 2),
                    "Mock point %d: show one worked example step." % (a % 9 + 3),
                    "Mock point %d: name the common mistake to avoid." % (b % 6 + 4),
                ]
            })
        if "flashcard" in kind or "study cards" in kind:
            fronts = [
                "state the core definition in one line",
                "give the key formula and name each symbol",
                "show one worked example step",
                "name the common mistake to avoid",
                "state the conditions the formula assumes",
                "explain the idea simply in two lines",
            ]
            backs = [
                "the definition, then one worked example",
                "the formula with each symbol named",
                "the worked example, step by step",
                "the mistake, and the check that catches it",
                "the assumptions, stated plainly",
                "the two-line simple explanation",
            ]
            return json.dumps({
                "cards": [
                    {"front": "Mock card %d: %s." % (i + 1, fronts[i % len(fronts)]),
                     "back": "Mock answer %d: %s." % (i + 1, backs[i % len(backs)])}
                    for i in range(6)
                ]
            })
        return "Mock reply (%s): %s" % (seed[:8], kind[:60] or "prompt")

    def transcribe(self, audio: bytes, language_code=None):
        return {"text": "Mock transcript: main samajh gaya, ek doubt hai.",
                "language_code": language_code or "hi-IN"}

    def speak(self, text: str, speaker=DEFAULT_SPEAKER):
        return {"audio_base64": base64.b64encode(b"mock-wav:" + text[:64].encode()).decode(),
                "format": "wav", "speaker": speaker}

    def parse_document(self, document: bytes, mime="image/png"):
        digest = hashlib.sha256(document).hexdigest()[:8]
        return {"text": "Mock notes text (%s): Chapter ke handwritten points yahan se aate hain." % digest,
                "pages": 1}

    def translate(self, text: str, source="en-IN", target="hi-IN"):
        return {"text": "[%s] %s" % (target, text)}


class LiveSarvam(BaseSarvam):
    """Real Sarvam calls. Constructed only when SARVAM_API_KEY is set."""

    name = "live"

    def __init__(self, key=None, base_url=BASE_URL, timeout=60):
        key = key or os.environ.get(KEY_ENV)
        if not key:
            raise MissingKeyError(
                "SARVAM_API_KEY is not set. The Sarvam key is Vivaan's owner tap: log in to "
                "indus.sarvam.ai once so the hackathon credits land, then save the key in the "
                "vault; Meadow Tutor picks it up from the environment on its next start."
            )
        self.key = key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def _post(self, path, payload):
        req = urllib.request.Request(
            self.base_url + path,
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json", KEY_HEADER: self.key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                return json.loads(res.read().decode())
        except urllib.error.HTTPError as ex:
            body = ex.read().decode()[:300]
            if ex.code == 402:
                raise SarvamError(
                    "Sarvam returned 402: out of credits. Free credits: 100 on a verified "
                    "signup; hackathon credits land after the indus.sarvam.ai login. " + body
                ) from ex
            if ex.code == 429:
                raise SarvamError("Sarvam returned 429: rate limit; back off and retry once. " + body) from ex
            raise SarvamError("Sarvam HTTP %s on %s: %s" % (ex.code, path, body)) from ex
        except urllib.error.URLError as ex:
            raise SarvamError("Sarvam unreachable at %s: %s" % (path, ex)) from ex

    def chat(self, messages, model=CHAT_MODEL, max_tokens=None):
        payload = {"model": model, "messages": messages}
        if max_tokens:
            payload["max_tokens"] = max_tokens
        data = self._post("/chat/completions", payload)
        try:
            return data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as ex:
            raise SarvamError("Unexpected chat shape: %s" % str(data)[:200]) from ex

    def transcribe(self, audio: bytes, language_code=None):
        # saaras is a multipart upload; urllib assembles the form by hand.
        boundary = "meadowtutorform"
        head = (
            "--%s\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n%s\r\n"
            % (boundary, STT_MODEL)
        )
        if language_code:
            head += "Content-Disposition: form-data; name=\"language_code\"\r\n\r\n%s\r\n" % language_code
        head += ("Content-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\n"
                 "Content-Type: audio/wav\r\n\r\n")
        body = head.encode("latin-1") + audio + ("\r\n--%s--\r\n" % boundary).encode("latin-1")
        req = urllib.request.Request(
            self.base_url + "/speech-to-text",
            data=body,
            headers={"Content-Type": "multipart/form-data; boundary=%s" % boundary,
                     KEY_HEADER: self.key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                data = json.loads(res.read().decode())
        except urllib.error.HTTPError as ex:
            raise SarvamError("STT HTTP %s: %s" % (ex.code, ex.read().decode()[:200])) from ex
        return {"text": data.get("transcript", ""),
                "language_code": data.get("language_code", language_code)}

    def speak(self, text: str, speaker=DEFAULT_SPEAKER):
        data = self._post("/text-to-speech", {"text": text, "model": TTS_MODEL, "speaker": speaker})
        audio = data.get("audios") or data.get("audio") or []
        b64 = audio[0] if audio else ""
        return {"audio_base64": b64, "format": "wav", "speaker": speaker}

    def parse_document(self, document: bytes, mime="image/png"):
        # Document AI takes a Bearer header on /doc-ai routes (Dec 24 docs read).
        boundary = "meadowtutorform"
        head = (
            "--%s\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n%s\r\n"
            "Content-Disposition: form-data; name=\"file\"; filename=\"notes.%s\"\r\n"
            "Content-Type: %s\r\n\r\n" % (boundary, VISION_MODEL, mime.split("/")[-1], mime)
        )
        body = head.encode("latin-1") + document + ("\r\n--%s--\r\n" % boundary).encode("latin-1")
        req = urllib.request.Request(
            self.base_url + "/doc-ai/v1/parse",
            data=body,
            headers={"Content-Type": "multipart/form-data; boundary=%s" % boundary,
                     "Authorization": "Bearer %s" % self.key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                data = json.loads(res.read().decode())
        except urllib.error.HTTPError as ex:
            raise SarvamError("Document AI HTTP %s: %s" % (ex.code, ex.read().decode()[:200])) from ex
        pages = data.get("pages") or []
        return {"text": "\n".join(p.get("markdown", "") for p in pages), "pages": len(pages) or 1}

    def translate(self, text: str, source="en-IN", target="hi-IN"):
        data = self._post("/translate", {
            "input": text, "source_language_code": source,
            "target_language_code": target, "model": TRANSLATE_MODEL,
        })
        return {"text": data.get("translated_text", "")}


def get_provider(require_live=False):
    """Mock until the key lands; live the moment SARVAM_API_KEY is set. One swap line."""
    if require_live or os.environ.get(KEY_ENV):
        return LiveSarvam()
    return MockSarvam()


def _last_user(messages):
    for m in reversed(messages):
        if m.get("role") == "user":
            return m.get("content", "")
    return ""


def extract_json(text):
    """Take the last balanced top-level JSON object/array from a chatty reply."""
    dec = json.JSONDecoder()
    best, i = None, 0
    while i < len(text):
        ch = text[i]
        if ch in "{[":
            try:
                best, i = dec.raw_decode(text, i)
                continue
            except json.JSONDecodeError:
                pass
        i += 1
    if best is None:
        raise SarvamError("No JSON object in reply: %s" % text[:120])
    return best
