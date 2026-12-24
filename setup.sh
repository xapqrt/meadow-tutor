#!/usr/bin/env bash
# Meadow Tutor setup wizard: checks what this Mac has, installs what is missing, and asks before anything big.
#
#   ./setup.sh           interactive setup (safe to run again: finished steps are skipped)
#   ./setup.sh --yes     same, answering every question with its recommended default
#   ./setup.sh --check   only report what is installed and what is missing
#
# Full command output goes to data/setup.log.
set -uo pipefail

cd "$(dirname "$0")" || exit 1
R="$(pwd)"
LOG="$R/data/setup.log"
mkdir -p "$R/data"
: > "$LOG"

YES=0; CHECK=0
for a in "$@"; do
	case "$a" in
		--yes|-y) YES=1 ;;
		--check) CHECK=1 ;;
		--help|-h) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
		*) echo "Unknown option: $a (try --help)"; exit 2 ;;
	esac
done

if [ -t 1 ]; then
	B=$'\033[1m'; D=$'\033[2m'; G=$'\033[32m'; Y=$'\033[33m'; RD=$'\033[31m'; C=$'\033[36m'; N=$'\033[0m'
else
	B=""; D=""; G=""; Y=""; RD=""; C=""; N=""
fi
ok()   { printf "  %s✓%s %s\n" "$G" "$N" "$*"; }
warn() { printf "  %s!%s %s\n" "$Y" "$N" "$*"; }
bad()  { printf "  %s✗%s %s\n" "$RD" "$N" "$*"; }
info() { printf "    %s%s%s\n" "$D" "$*" "$N"; }
STEP=0; TOTAL=10
step() { STEP=$((STEP + 1)); printf "\n%s[%d/%d] %s%s\n" "$B" "$STEP" "$TOTAL" "$*" "$N"; }

# ask "Question?" default(y|n) -> returns 0 for yes
ask() {
	local q="$1" def="${2:-y}" hint reply
	[ "$def" = "y" ] && hint="Y/n" || hint="y/N"
	if [ "$YES" = "1" ] || [ ! -t 0 ]; then
		[ "$def" = "y" ]; return
	fi
	printf "    %s?%s %s %s[%s]%s " "$C" "$N" "$q" "$D" "$hint" "$N"
	read -r reply
	reply="$(printf '%s' "$reply" | tr '[:upper:]' '[:lower:]')"
	[ -z "$reply" ] && reply="$def"
	[ "$reply" = "y" ] || [ "$reply" = "yes" ]
}

# run "label" cmd... : runs quietly into the log, shows the time taken, and the log tail on failure
run() {
	local label="$1"; shift
	local t0=$SECONDS
	printf "    %s…%s %s" "$D" "$N" "$label"
	echo "\$ $*" >> "$LOG"
	if "$@" >> "$LOG" 2>&1; then
		printf "\r  %s✓%s %s %s(%ss)%s\n" "$G" "$N" "$label" "$D" "$((SECONDS - t0))" "$N"
		return 0
	fi
	printf "\r  %s✗%s %s\n" "$RD" "$N" "$label"
	tail -n 15 "$LOG" | sed 's/^/      /'
	info "Full log: $LOG"
	return 1
}

UV=""; if command -v uv >/dev/null 2>&1; then UV="$(command -v uv)"; elif [ -x "$HOME/.local/bin/uv" ]; then UV="$HOME/.local/bin/uv"; fi
AGY=""; if command -v agy >/dev/null 2>&1; then AGY="$(command -v agy)"; elif [ -x "$HOME/.local/bin/agy" ]; then AGY="$HOME/.local/bin/agy"; fi
OS="$(uname -s)"; ARCH="$(uname -m)"
MAC=0; [ "$OS" = "Darwin" ] && MAC=1
SILICON=0; [ "$MAC" = "1" ] && [ "$ARCH" = "arm64" ] && SILICON=1
FAILED=()
SUMMARY=()
note() { SUMMARY+=("$1"); }

cat <<EOF

${B}Meadow Tutor setup${N}
${D}A personal JEE tutor that runs on this Mac. Gemini (through the Antigravity CLI) is the teacher.
Nothing big is downloaded without asking. Run this again any time: finished steps are skipped.${N}
EOF

# ---------------------------------------------------------------- 1. this Mac
step "This computer"
if [ "$SILICON" = "1" ]; then
	ok "macOS $(sw_vers -productVersion) on Apple Silicon ($(sysctl -n machdep.cpu.brand_string 2>/dev/null))"
	MEM_GB=$(( $(sysctl -n hw.memsize) / 1073741824 ))
	if [ "$MEM_GB" -ge 16 ]; then ok "${MEM_GB} GB memory"; else warn "${MEM_GB} GB memory: voice mode needs about 2.5 GB free while it is on"; fi
elif [ "$MAC" = "1" ]; then
	warn "Intel Mac: the tutor works, but voice mode and fast OCR need Apple Silicon"
else
	warn "$OS: the tutor runs with ./start.sh in a terminal. Voice mode, Apple Vision OCR and launchd are macOS only"
fi
FREE_GB=$(df -g "$R" 2>/dev/null | awk 'NR==2 {print $4}')
[ -n "${FREE_GB:-}" ] && { [ "$FREE_GB" -ge 8 ] && ok "${FREE_GB} GB free disk" || warn "${FREE_GB} GB free disk: voice mode needs about 4 GB"; }

# ---------------------------------------------------------------- 2. tools
step "Tools"
if [ "$MAC" = "1" ]; then
	if xcode-select -p >/dev/null 2>&1 && command -v swiftc >/dev/null 2>&1; then
		ok "Xcode Command Line Tools (for the on-device OCR tool)"
	else
		bad "Xcode Command Line Tools are missing"
		if [ "$CHECK" = "0" ] && ask "Open Apple's installer for them now?" y; then
			xcode-select --install >/dev/null 2>&1 || true
			info "Finish the installer window, then run ./setup.sh again."
			exit 0
		fi
		FAILED+=("Xcode Command Line Tools")
	fi
fi
if [ -n "$UV" ]; then
	ok "uv $("$UV" --version 2>/dev/null | awk '{print $2}') (Python environments)"
else
	bad "uv is missing (it installs Python and the tutor's packages)"
	if [ "$CHECK" = "0" ] && ask "Install uv from astral.sh now?" y; then
		if run "Installing uv" sh -c 'curl -LsSf https://astral.sh/uv/install.sh | sh'; then
			UV="$HOME/.local/bin/uv"
		else FAILED+=("uv"); fi
	else FAILED+=("uv"); fi
fi
if command -v node >/dev/null 2>&1; then
	NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
	if [ "$NODE_MAJOR" -ge 20 ]; then ok "Node.js $(node --version)"; else bad "Node.js $(node --version) is too old: install version 20 or newer"; FAILED+=("Node.js 20+"); fi
else
	bad "Node.js is missing: install it with 'brew install node' or from https://nodejs.org (version 20 or newer)"
	FAILED+=("Node.js")
fi

# ---------------------------------------------------------------- 3. Gemini
step "Gemini through the Antigravity CLI (agy)"
if [ -z "$AGY" ]; then
	bad "agy is not installed"
	info "Install the Antigravity CLI and sign in with the Google account that has your Gemini subscription."
	info "The tutor uses it for all teaching. No API key is needed."
	FAILED+=("agy (Antigravity CLI)")
else
	ok "agy found at $AGY"
	if [ "$CHECK" = "0" ] || [ "$YES" = "1" ]; then
		printf "    %s…%s Checking that agy is signed in" "$D" "$N"
		REPLY_TXT="$(cd /tmp && "$AGY" -p "Reply with exactly the word OK." --print-timeout 90s 2>>"$LOG" | tr -d '[:space:]')"
		if printf '%s' "$REPLY_TXT" | grep -qi "ok"; then
			printf "\r  %s✓%s agy is signed in and Gemini answers                \n" "$G" "$N"
		else
			printf "\r  %s✗%s agy did not answer                                  \n" "$RD" "$N"
			info "Run 'agy' once in a terminal and sign in, then run ./setup.sh again."
			FAILED+=("agy sign-in")
		fi
	fi
fi

# ---------------------------------------------------------------- 4. backend
step "Tutor server (Python)"
BPY="$R/backend/.venv/bin/python"
if [ -x "$BPY" ] && "$BPY" -c "import fastapi, sympy, scipy, pymupdf" >/dev/null 2>&1; then
	ok "backend/.venv is ready ($("$BPY" --version))"
elif [ "$CHECK" = "1" ]; then
	bad "backend/.venv is missing or incomplete"; FAILED+=("backend")
elif [ -z "$UV" ]; then
	bad "Needs uv (see Tools)"; FAILED+=("backend")
else
	run "Creating backend/.venv (Python 3.12)" "$UV" venv --python 3.12 "$R/backend/.venv" --allow-existing \
		&& run "Installing server packages" "$UV" pip install --python "$BPY" -r "$R/backend/requirements.txt" \
		&& run "Checking the server imports" sh -c "cd '$R/backend' && '$BPY' -c 'import app.main'" \
		|| FAILED+=("backend")
fi

# ---------------------------------------------------------------- 5. frontend
step "Web app"
if [ -f "$R/frontend/dist/index.html" ] && [ "$R/frontend/dist/index.html" -nt "$R/frontend/package.json" ] \
	&& [ -z "$(find "$R/frontend/src" -newer "$R/frontend/dist/index.html" -type f 2>/dev/null | head -1)" ]; then
	ok "frontend/dist is built and up to date"
elif [ "$CHECK" = "1" ]; then
	bad "frontend/dist is missing or older than the source"; FAILED+=("frontend")
elif ! command -v npm >/dev/null 2>&1; then
	bad "Needs Node.js (see Tools)"; FAILED+=("frontend")
else
	run "Installing web packages" sh -c "cd '$R/frontend' && npm ci --no-audit --no-fund" \
		&& run "Building the web app" sh -c "cd '$R/frontend' && npm run build" \
		|| FAILED+=("frontend")
fi

# ---------------------------------------------------------------- 6. OCR tool
step "Reading scanned PDFs"
if [ "$MAC" != "1" ]; then
	warn "Skipped: Apple Vision OCR needs macOS (PDFs with a text layer still work)"
elif [ -x "$R/ocr/vision-ocr" ] && [ "$R/ocr/vision-ocr" -nt "$R/ocr/vision-ocr.swift" ]; then
	ok "On-device Vision OCR tool is built"
elif [ "$CHECK" = "1" ]; then
	warn "Vision OCR tool not built yet (it builds on first use)"
else
	run "Building the Vision OCR tool" /usr/bin/swiftc -O "$R/ocr/vision-ocr.swift" -o "$R/ocr/vision-ocr" || FAILED+=("OCR tool")
fi
info "OCR only ever runs on a PDF after you press Read under Sources."

# ---------------------------------------------------------------- 7. voice
step "Voice mode (talk to your teacher)"
VPY="$R/voice/.venv/bin/python"
if [ "$SILICON" != "1" ]; then
	warn "Skipped: voice mode needs an Apple Silicon Mac"
	note "Voice mode: not available on this computer"
elif [ -x "$VPY" ] && "$VPY" -c "import mlx_audio" >/dev/null 2>&1; then
	ok "voice/.venv is ready (Kokoro voice + Whisper hearing)"
	note "Voice mode: ready (press Talk on the Stage)"
elif [ "$CHECK" = "1" ]; then
	warn "Not set up (optional)"
	note "Voice mode: not set up (run ./setup.sh to add it)"
else
	info "Hands-free tutoring: speak English or Hinglish, the teacher answers aloud and highlights each word."
	info "Downloads about 3.5 GB once. Uses about 2.5 GB memory only while voice mode is on."
	if ask "Set up voice mode now?" y; then
		if run "Setting up voice (this takes a few minutes)" bash "$R/voice/setup.sh"; then
			note "Voice mode: ready (press Talk on the Stage)"
		else FAILED+=("voice"); fi
	else
		note "Voice mode: skipped (run ./setup.sh again to add it)"
	fi
fi

# ---------------------------------------------------------------- 8. animations
step "Animations (Manim)"
MPY="$R/manim/.venv/bin/python"
if [ -x "$MPY" ] && "$MPY" -c "import manim" >/dev/null 2>&1; then
	ok "manim/.venv is ready"
	note "Animations: ready"
elif [ "$CHECK" = "1" ]; then
	warn "Not set up (optional)"
	note "Animations: not set up"
elif [ -z "$UV" ]; then
	warn "Skipped: needs uv"
else
	info "Short animated explanations made on this Mac. About 280 MB, plus TinyTeX (about 350 MB) for maths in videos."
	if ask "Set up animations now?" n; then
		if run "Creating manim/.venv" "$UV" venv --python 3.12 "$R/manim/.venv" --allow-existing \
			&& run "Installing Manim" "$UV" pip install --python "$MPY" "manim==0.22.1"; then
			note "Animations: ready"
			if ! command -v latex >/dev/null 2>&1 && [ ! -d "$HOME/Library/TinyTeX" ]; then
				if ask "Install TinyTeX for maths in videos (downloads from yihui.org)?" y; then
					run "Installing TinyTeX" sh -c 'curl -sL "https://yihui.org/tinytex/install-bin-unix.sh" | sh' || FAILED+=("TinyTeX")
				fi
			fi
		else FAILED+=("animations"); fi
	else
		note "Animations: skipped"
	fi
fi

# ---------------------------------------------------------------- 9. start on demand
step "Start the tutor"
if [ "$CHECK" = "1" ]; then
	if [ "$MAC" = "1" ] && launchctl print "gui/$(id -u)/com.jeetutor.app" >/dev/null 2>&1; then
		ok "Installed: macOS starts the tutor when you open http://127.0.0.1:8787"
	else
		warn "Not installed yet"
	fi
elif [ ${#FAILED[@]} -gt 0 ] && printf '%s\n' "${FAILED[@]}" | grep -qE "backend|frontend"; then
	bad "Skipped: the server or the web app is not ready (see above)"
elif [ "$MAC" = "1" ]; then
	info "macOS will start the tutor the moment you open the page and stop it after 15 idle minutes."
	OVERNIGHT=0
	info "Optional: a 3:00 AM job can prepare tomorrow's session with Gemini while the Mac is idle."
	if ask "Turn on the 3:00 AM session builder?" n; then OVERNIGHT=1; fi
	if run "Installing the on-demand tutor" sh -c "JEE_OVERNIGHT=$OVERNIGHT '$R/start.sh' >/dev/null"; then
		note "Opens at: http://127.0.0.1:8787 (bookmark it)"
		[ "$OVERNIGHT" = "1" ] && note "3:00 AM session builder: on" || note "3:00 AM session builder: off"
	else FAILED+=("start"); fi
else
	note "Start it with: ./start.sh (keep the terminal open), then open http://127.0.0.1:8787"
fi

# ---------------------------------------------------------------- 10. health
step "Health check"
if curl -s -m 20 -o /dev/null -w "%{http_code}" http://127.0.0.1:8787/api/health 2>/dev/null | grep -q 200; then
	ok "The tutor answers at http://127.0.0.1:8787"
	TESTS="$(curl -s -m 20 http://127.0.0.1:8787/api/selftest 2>/dev/null | python3 -c "import json,sys; d=json.load(sys.stdin); print('%s/%s' % (d.get('passed'), d.get('total')))" 2>/dev/null)"
	[ -n "$TESTS" ] && ok "Built-in self-test: $TESTS checks passed"
else
	warn "The tutor is not answering yet (open http://127.0.0.1:8787 to start it)"
fi

# ---------------------------------------------------------------- summary
printf "\n%sSummary%s\n" "$B" "$N"
for s in "${SUMMARY[@]}"; do printf "  • %s\n" "$s"; done
if [ ${#FAILED[@]} -gt 0 ]; then
	printf "\n%sNeeds attention:%s %s\n" "$Y" "$N" "$(IFS=', '; echo "${FAILED[*]}")"
	printf "%sFix the items above, then run ./setup.sh again. Full log: %s%s\n" "$D" "$LOG" "$N"
	exit 1
fi
printf "\n%sAll set.%s Open %shttp://127.0.0.1:8787%s, add a chapter's PDFs with %s+ New chapter%s, and start learning.\n\n" \
	"$G" "$N" "$B" "$N" "$B" "$N"
