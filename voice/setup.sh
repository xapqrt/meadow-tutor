#!/usr/bin/env bash
# Idempotent one-command setup for the local MLX voice tutor engine.
# Creates/refreshes voice/.venv with uv, installs pinned deps, and pre-downloads
# the default TTS (Kokoro-82M-bf16) and STT (whisper-large-v3-turbo) models.
set -euo pipefail

VOICE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_DIR="$VOICE_DIR/.venv"
REQ_FILE="$VOICE_DIR/requirements.txt"

TTS_MODEL="${JEE_TTS_MODEL:-mlx-community/Kokoro-82M-bf16}"
STT_MODEL="${JEE_STT_MODEL:-mlx-community/whisper-large-v3-turbo}"

# Locate uv
if command -v uv >/dev/null 2>&1; then
  UV="$(command -v uv)"
elif [ -x "$HOME/.local/bin/uv" ]; then
  UV="$HOME/.local/bin/uv"
else
  echo "ERROR: uv is not installed. Install it from https://docs.astral.sh/uv/" >&2
  exit 1
fi

echo "==> [1/4] Creating/checking virtual environment at $VENV_DIR"
if [ ! -x "$VENV_DIR/bin/python" ]; then
  "$UV" venv --python 3.12 "$VENV_DIR"
else
  echo "    Reusing existing voice/.venv ($("$VENV_DIR/bin/python" --version))"
fi

echo "==> [2/4] Installing pinned dependencies from $REQ_FILE"
"$UV" pip install --python "$VENV_DIR/bin/python" -r "$REQ_FILE"

echo "==> [3/4] Ensuring spaCy English model for Kokoro G2P"
if "$VENV_DIR/bin/python" -c "import importlib.util, sys; sys.exit(0 if importlib.util.find_spec('en_core_web_sm') else 1)"; then
  echo "    en_core_web_sm already installed."
else
  echo "    Downloading en_core_web_sm..."
  "$UV" pip install --python "$VENV_DIR/bin/python" \
    "https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"
fi

echo "==> [4/4] Pre-downloading voice models"
"$VENV_DIR/bin/python" - "$TTS_MODEL" "$STT_MODEL" <<'PY'
import sys
from huggingface_hub import hf_hub_download, snapshot_download

for repo in sys.argv[1:]:
    print(f"    Downloading {repo} ...")
    path = snapshot_download(repo)
    print(f"    Ready: {path}")

# mlx-community/whisper-large-v3-turbo omits the HF processor/tokenizer files.
stt_repo = sys.argv[2]
if "whisper" in stt_repo.lower():
    from transformers import WhisperProcessor
    proc_repo = "openai/whisper-large-v3-turbo" if "turbo" in stt_repo.lower() else "openai/whisper-large-v3"
    print(f"    Caching WhisperProcessor + alignment config from {proc_repo} ...")
    WhisperProcessor.from_pretrained(proc_repo)
    hf_hub_download(proc_repo, "generation_config.json")
PY

# Optional: also pre-download Qwen3-TTS if requested with WITH_QWEN3=1
if [ "${WITH_QWEN3:-0}" = "1" ]; then
  echo "==> [opt] Pre-downloading mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit"
  "$VENV_DIR/bin/python" -c "from huggingface_hub import snapshot_download; print(snapshot_download('mlx-community/Qwen3-TTS-12Hz-0.6B-CustomVoice-8bit'))"
fi

echo "==> Voice setup complete."
