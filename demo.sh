#!/bin/sh
# Meadow Tutor, one command, zero setup: mock data, no signup, no API key.
#   git clone https://github.com/xapqrt/meadow-tutor.git && cd meadow-tutor && ./demo.sh
# then open http://127.0.0.1:8000 (override the port with TUTOR_PORT; if the
# default port is already taken by another app, it picks the next free one)
set -e
cd "$(dirname "$0")"

# set the expectation a stranger actually has: the first run installs deps
if [ -z "$MEADOW_QUIET" ]; then
  echo "Meadow Tutor demo: first run installs dependencies (a minute or two), later runs start in seconds."
fi

if ! command -v uv >/dev/null 2>&1; then
  echo "one-time: installing uv (a fast Python package manager)..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

if [ ! -d backend/.venv-demo ]; then
  echo "one-time: installing backend dependencies..."
  ( rm -rf backend/.venv-demo && cd backend && uv venv .venv-demo && uv pip install --python .venv-demo/bin/python -r requirements.txt )
fi

# bundle the mock deck so the desk is never empty (no signup, no key)
mkdir -p backend/data data
for f in backend/demo/seed/*.json; do
  [ -e "backend/data/$(basename "$f")" ] || cp "$f" backend/data/
done

PORT="${TUTOR_PORT:-8000}"
# fall back to the next free port when the default is taken, so the demo
# still boots on a machine that already runs something on :8000
FREE_PORT=$(python3 - "$PORT" << "PYEOF"
import socket, sys
port = int(sys.argv[1])
for _ in range(20):
    s = socket.socket()
    try:
        s.bind(("127.0.0.1", port))
        s.close()
        print(port)
        break
    except OSError:
        s.close()
        port += 1
PYEOF
)
if [ -n "$FREE_PORT" ]; then
  if [ "$FREE_PORT" != "$PORT" ]; then
    echo "note: port $PORT is busy, using $FREE_PORT instead"
  fi
  PORT="$FREE_PORT"
fi
# A fresh SRS store per boot (0330 fire): deck builds mint new cards every run,
# so a shared store accumulates stale due cards from old boots that inflate the
# desk headline. demo_seed re-plants the mock-history rows the chips need.
find /tmp -maxdepth 1 -type d -name 'mt-demo-store.*' -mmin +120 -exec rm -rf {} + 2>/dev/null || true
export SARVAM_STORE_DIR="$(mktemp -d /tmp/mt-demo-store.XXXXXX)"
echo "starting Meadow Tutor demo (mock data included): http://127.0.0.1:$PORT"
cd backend
exec .venv-demo/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port "$PORT"
