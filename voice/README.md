# Local MLX Voice Engine (`voice/`)

On-demand local speech-to-text (STT) and text-to-speech (TTS) server for JEE Tutor's live voice mode (`/api/voice/live`).
Runs in its own `uv` virtual environment (`voice/.venv`) so the FastAPI backend stays light.

## Quick Setup

```bash
./voice/setup.sh
```

`setup.sh` is idempotent: it creates or reuses `voice/.venv` (Python 3.12 via `uv`), installs pinned dependencies from `voice/requirements.txt`, ensures `en_core_web_sm` is present for Kokoro G2P, and pre-downloads the default TTS/STT models (plus the `openai/whisper-large-v3-turbo` processor and alignment heads).

Set `WITH_QWEN3=1 ./voice/setup.sh` if you also want to pre-download the optional secondary English TTS model (`mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit`).

## Lifecycle & Memory

- **Idle when unused**: `VoiceManager` in `backend/app/voicelive.py` spawns `voice/.venv/bin/python voice/server.py --host 127.0.0.1 --port 8796` only when a student opens `/api/voice/live`.
- **Lazy model loading**: `/health` returns `ready: true` immediately without touching the GPU. Whisper loads in the background when `/stt` connects (while the student speaks), and Kokoro loads on the first `/tts` call (~0.4–0.6 s).
- **Idle shutdown**: After 5 minutes (`JEE_VOICE_IDLE_S=300`) with zero active live sessions, `VoiceManager` sends `SIGTERM` to the voice process group so RAM/GPU memory drops back to 0.
- **Verified**: With `JEE_VOICE_IDLE_S=5`, `voice/server.py` exited cleanly after 5 s, port `8796` closed, and `/api/voice/status` reported `running: false`.

## Hardware

Measured on **Apple M4, 16 GB RAM, macOS**, Python 3.12, `mlx 0.33.0`, `mlx-audio 0.6.12`.

## TTS Benchmark

English 15-word sentence (`voice/benchmark.py`):
> *"At equilibrium, the forward and reverse reaction rates become equal, so concentrations stay constant."*

Hinglish sentence:
> *"Dekho, Kc aur Kp ka relation simple hai: Kp equals Kc times RT to the power delta n."*

| Model | Disk | Load (s) | EN TTFA (ms) | EN Total (ms) | EN Audio (s) | EN RTF | Hinglish Total (ms) | Hinglish RTF | Peak RSS (MB) | Native Hindi |
|---|---|---|---|---|---|---|---|---|---|---|
| **`mlx-community/Kokoro-82M-bf16`** *(default)* | 339 MB | **0.59** | **418** (445 stream) | **436** | 6.88 | **0.063** | **447–698** | **0.059–0.082** | **759** | **Yes** (`hf_alpha`, `hf_beta`, `hm_omega`, `hm_psi`) |
| `mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit` *(optional)* | 1.97 GB | 4.16 | 246 stream / 5141 non-stream | 3542 stream / 5302 non-stream | 7.92 / 8.72 | 0.447 / 0.608 | 14195 (TTFA 3615) | 1.160 | 1022 | No (zh/en/eu/ja/ko/ru only) |
| `mlx-community/Ming-3.0-tts-0.5B-bf16` *(not benchmarked)* | 3.00 GB | — | — | — | — | — | — | — | — | No (`zh`/`en`/`ja`/`ko`/`de`/`fr`/`es` only) |

> Only `config.json` was cached for `Ming-3.0-tts-0.5B-bf16` (3.00 GB full download) and `Qwen3-TTS-12Hz-0.6B-CustomVoice-bf16`. Since Ming-3.0 lacks Hindi support and exceeds the lightweight RAM budget, it was not downloaded.

### Default TTS: `mlx-community/Kokoro-82M-bf16` (English only)

- Fastest load (0.59 s), sub-500 ms TTFA (418 ms non-stream), ~16× real-time (`RTF = 0.063`), lowest memory (759 MB RSS).
- Voices exposed on `/health` and `ready` (English only; the voice never auto-switches on Hinglish input):
  - `af_heart` — Heart (US Female) *(default)*
  - `am_michael` — Michael (US Male)
  - `bf_emma` — Emma (UK Female)
  - `bm_george` — George (UK Male)
- Optional secondary model (`Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit`): `ryan`, `aiden`, `serena`, `vivian`, `eric`, `dylan`.

> **STT vs TTS language policy:** STT continues to understand both English and Hinglish (romanized Latin output with `voice/hinglish.py` Devanagari→Latin transliteration). TTS is English-only (`hf_alpha`/`hm_omega`, `roman_to_devanagari_for_tts()`, and automatic Hinglish voice switching were removed).

## STT Benchmark

Model: **`mlx-community/whisper-large-v3-turbo`** (1.61 GB, multilingual, `word_timestamps=True`, romanized Hinglish `initial_prompt` + `voice/hinglish.py` Devanagari→Latin transliteration).

> Note: `mlx-community/whisper-large-v3-turbo` omits the HuggingFace processor/tokenizer files. `voice/server.py` and `voice/bench_stt.py` automatically attach `WhisperProcessor` and `alignment_heads` from `openai/whisper-large-v3-turbo`.

| Test WAV (macOS `say -v Rishi`, 16 kHz PCM16) | Expected | Got (romanized) | Audio (s) | Latency (ms) | RTF | Words | `is_hinglish` |
|---|---|---|---|---|---|---|---|
| `q_en.wav` | `"What is the difference between the reaction quotient Q and the equilibrium constant Kc?"` | `"What is the difference between the reaction quotient Q and the equilibrium constant Kc?"` | 5.45 | 2044 | 0.375 | 14 | `false` |
| `q_hi.wav` | `"yaar ye Kc wala formula samajh nahi aaya, Q aur K mein kya difference hai"` | `"Yaar ye Kc wala formula samad nahi naya, Q aur K mein kya difference hai?"` | 5.24 | 2081 | 0.397 | 15 | `true` |

- Standalone STT load time: **3.95 s**, Peak RSS: **1999 MB**.
- **Combined `voice/server.py` RSS (Kokoro + Whisper both loaded)**: **~2497 MB (2.44 GB)** — comfortably under 3 GB.

## End-to-End Test Results (`doc=35`, Chemical Equilibrium)

Run via `voice/try_live.py` against a test backend on `:8795` with a read-only copy of `data/tutor.db` at `/tmp/voicetest.db`.

| Scenario | Cold/Warm | `ready` | Partials | `final` latency | Backchannel | First `teacher_text` | First `say` audio | Voice used | Result |
|---|---|---|---|---|---|---|---|---|---|
| English (`q_en.wav`) | Cold | 0.41 s | 0 (first load) | 4745 ms | 6325 ms (all 5 pre-cached) | 21.2 s | 21.4 s | `af_heart` | 6 `say` clips, 2 cues, `turn_end` (`voice/sample_english.wav`, 24.40 s) |
| Hinglish (`q_hi.wav`) | Warm | 0.00 s | 2 | 3291 ms (`eot`) | 3974 ms (680 ms cold cache for `hf_alpha`) | 15.6 s | 15.9 s | **`hf_alpha`** (auto) | 7 `say` clips, 1 cue, `turn_end` (30.50 s) |
| Hinglish (`q_hi.wav`, native Devanagari TTS) | Cold | 0.40 s | 0 (first load) | 5443 ms | 6654 ms | 22.4 s | 23.2 s | **`hf_alpha`** (auto) | 5 `say` clips, 2 cues, `turn_end` (`voice/sample_hinglish.wav`, 27.62 s) |
| Interrupt mid-speech (`--interrupt-after-say`) | Warm | 0.00 s | 2 | 2962 ms | **2966 ms (4 ms!)** | 13.3 s | 13.7 s | `af_heart` | `stopped` received immediately after `say#1` |
| Push-to-talk release (`--mute-to-finalize`) | Warm | 0.00 s | 2 | 2991 ms (0 ms silence wait) | 2994 ms | 15.9 s | 16.1 s | `af_heart` | Immediate `finalize` bypassed EoT silence wait |

## API Endpoints (`voice/server.py`)

- `GET /health` — `{ready, tts, stt, voices, models}`
- `GET /voices?model=...` — voices for default or specified model
- `GET /models` — models and their voices
- `POST /tts` — `{text, model?, voice?, rate?}` → `{audio (b64 PCM16), sampleRate, duration_s, words, model, voice}`
- `WS /stt` — binary 16 kHz PCM16 mono frames + `{"type":"finalize"}` / `{"type":"reset"}` → `vad`, `partial`, `final` (with word timestamps & `first_speech_at`), `error`

## Testing & Samples

- Regenerate samples or test live:
  ```bash
  voice/.venv/bin/python voice/try_live.py /tmp/voicetest/q_en.wav \
    --url "ws://127.0.0.1:8795/api/voice/live?doc=35" \
    --save-wav voice/sample_english.wav
  ```
- Existing listenable samples:
  - `voice/sample_english.wav`
  - `voice/sample_hinglish.wav`
