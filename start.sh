#!/bin/sh
# One-time setup (safe to re-run): macOS starts the tutor whenever you open http://127.0.0.1:8787 and it stops
# itself after 15 idle minutes, so after this you never run a script again: just open the page (bookmark it).
cd "$(dirname "$0")" || exit 1
R="$(pwd)"; P="$HOME/Library/LaunchAgents/com.jeetutor.app.plist"; mkdir -p data
[ -d frontend/dist ] || (cd frontend && npm run build)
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
