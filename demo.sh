#!/bin/sh
# Meadow Tutor, one command, zero setup: mock data, no signup, no API key.
#   git clone https://github.com/xapqrt/meadow-tutor.git && cd meadow-tutor && ./demo.sh
# then open http://127.0.0.1:8000 (override the port with TUTOR_PORT)
set -e
cd "$(dirname "$0")"

if ! command -v uv >/dev/null 2>&1; then
  echo "one-time: installing uv (a fast Python package manager)..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

if [ ! -d backend/.venv-demo ]; then
  echo "one-time: installing backend dependencies..."
  ( cd backend && uv venv .venv-demo && uv pip install --python .venv-demo/bin/python -r requirements.txt )
fi

# bundle the mock deck so the desk is never empty (no signup, no key)
mkdir -p backend/data data
for f in backend/demo/seed/*.json; do
  [ -e "backend/data/$(basename "$f")" ] || cp "$f" backend/data/
done

PORT="${TUTOR_PORT:-8000}"
echo "starting Meadow Tutor demo (mock data included): http://127.0.0.1:$PORT"
cd backend
exec .venv-demo/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port "$PORT"
