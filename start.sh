#!/bin/sh
# Meadow Tutor (macOS) — one-time setup & daily-driver health check.
# Usage:
#   ./start.sh          Install the on-demand app (launchd) and open the browser
#                       (JEE_OVERNIGHT=1 ./start.sh also installs the 3:00 AM overnight session builder)
#   ./start.sh doctor   Verify Apple Silicon Mac environment, SQLite WAL/FTS5, SymPy, voice engine, and launchd agents

cd "$(dirname "$0")" || exit 1
R="$(pwd)"
OS_NAME="$(uname -s)"

if [ "$1" = "doctor" ]; then
  echo "Meadow Tutor Doctor ($OS_NAME)"
  echo "---------------------------"
  echo "Repo:      $R"
  echo "Arch:      $(uname -m) ($(sw_vers -productVersion 2>/dev/null || uname -s))"
  PY="$R/backend/.venv/bin/python"
  [ -x "$PY" ] || PY="$(command -v python3)"
  if [ -x "$PY" ]; then
    echo "Python:    $($PY --version 2>&1) ($PY)"
    "$PY" - << 'PYEOF'
import importlib.util, platform, sqlite3, sys
for mod in ("fastapi", "sympy", "scipy", "numpy", "fsrs", "z3", "rdkit"):
    ok = importlib.util.find_spec(mod) is not None
    print(f"  module {mod:8s}: {'OK' if ok else 'MISSING'}")
con = sqlite3.connect(":memory:")
try:
    con.execute("CREATE VIRTUAL TABLE t USING fts5(x)")
    print("  sqlite fts5    : OK")
except Exception as e:
    print(f"  sqlite fts5    : MISSING ({e})")
mlx = importlib.util.find_spec("mlx_audio") is not None
fallback_tts = 'macOS say (install mlx-audio for neural TTS)' if platform.system() == 'Darwin' else 'Browser Web Speech API fallback (Linux)'
print(f"  voice engine   : {'mlx-audio (Kokoro-82M neural)' if mlx else fallback_tts}")
PYEOF
  else
    echo "Python:    MISSING"
  fi
  if [ -d "$R/frontend/dist" ]; then
    echo "Frontend:  built ($R/frontend/dist)"
  else
    echo "Frontend:  NOT BUILT (run: cd frontend && npm run build)"
  fi
  if [ "$OS_NAME" = "Darwin" ]; then
  for lbl in com.jeetutor.app com.jeetutor.overnight; do
    if launchctl print "gui/$(id -u)/$lbl" >/dev/null 2>&1; then
      echo "launchd:   $lbl loaded"
    else
      echo "launchd:   $lbl not loaded (run ./start.sh)"
    fi
  done
  fi
  if lsof -iTCP:8787 -sTCP:LISTEN >/dev/null 2>&1 || ss -tln 2>/dev/null | grep -q ":8787 "; then
    echo "Port 8787: listening"
  else
    if [ "$OS_NAME" = "Darwin" ]; then echo "Port 8787: idle (starts on demand via launchd socket)"; else echo "Port 8787: idle (run ./start.sh to start)"; fi
  fi
  exit 0
fi

mkdir -p "$R/data"
if [ "$OS_NAME" != "Darwin" ]; then
  [ -d "$R/frontend/dist" ] || (cd "$R/frontend" && npm run build)
  PY="$R/backend/.venv/bin/python"; [ -x "$PY" ] || PY="$(command -v python3)"
  echo "Starting Meadow Tutor on http://127.0.0.1:8787 ($OS_NAME)"
  exec "$PY" -m uvicorn app.main:app --app-dir "$R/backend" --host 127.0.0.1 --port 8787
fi
mkdir -p "$HOME/Library/LaunchAgents"
[ -d "$R/frontend/dist" ] || (cd "$R/frontend" && npm run build)

# The 3:00 AM overnight session builder runs Gemini while the Mac sleeps: only when asked for (JEE_OVERNIGHT=1).
if [ "${JEE_OVERNIGHT:-0}" = "1" ]; then
OP="$HOME/Library/LaunchAgents/com.jeetutor.overnight.plist"
cat > "$OP" <<OPL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.jeetutor.overnight</string>
  <key>ProgramArguments</key>
  <array><string>$R/backend/.venv/bin/python</string><string>-m</string><string>app.overnight</string></array>
  <key>WorkingDirectory</key><string>$R/backend</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$R/data/overnight.log</string>
  <key>StandardErrorPath</key><string>$R/data/overnight.log</string>
</dict>
</plist>
OPL
launchctl print "gui/$(id -u)/com.jeetutor.overnight" >/dev/null 2>&1 || launchctl bootstrap "gui/$(id -u)" "$OP"
fi

P="$HOME/Library/LaunchAgents/com.jeetutor.app.plist"
cat > "$P" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.jeetutor.app</string>
  <key>ProgramArguments</key>
  <array><string>$R/backend/.venv/bin/python</string><string>-m</string><string>app.serve</string></array>
  <key>WorkingDirectory</key><string>$R/backend</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>Sockets</key>
  <dict><key>Listeners</key>
    <dict><key>SockNodeName</key><string>127.0.0.1</string><key>SockServiceName</key><string>8787</string><key>SockFamily</key><string>IPv4</string></dict>
  </dict>
  <key>StandardOutPath</key><string>$R/data/backend.log</string>
  <key>StandardErrorPath</key><string>$R/data/backend.log</string>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
PL
launchctl print "gui/$(id -u)/com.jeetutor.app" >/dev/null 2>&1 || launchctl bootstrap "gui/$(id -u)" "$P"

open http://127.0.0.1:8787
echo "Ready: open http://127.0.0.1:8787 any time. It starts itself and stops when idle."
