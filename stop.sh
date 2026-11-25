#!/bin/sh
# Stop the tutor right now (it starts again the next time you open the page).
# ./stop.sh --off   also stops it starting on its own (undo with ./start.sh).
launchctl kill TERM "gui/$(id -u)/com.jeetutor.app" 2>/dev/null
pkill -f "agy acp"; pkill -f "This folder holds study material"
if [ "$1" = "--off" ]; then launchctl bootout "gui/$(id -u)/com.jeetutor.app" 2>/dev/null; echo "Tutor stopped and will not start on its own."; else echo "Tutor stopped (starts again when you open the page)."; fi
