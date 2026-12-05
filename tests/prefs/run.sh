#!/bin/bash
# Runs the settings page test on an off-screen GTK display (broadway) with in-memory settings.
set -u
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/glassdesk-prefs.XXXXXX")
display=$(( 40 + RANDOM % 50 ))
gtk4-broadwayd ":$display" >/dev/null 2>&1 &
broadway=$!
trap 'kill $broadway 2>/dev/null; rm -rf "$tmp"' EXIT
cp extension/schemas/*.xml "$tmp/"
glib-compile-schemas "$tmp"
sleep 0.5
GDK_BACKEND=broadway BROADWAY_DISPLAY=":$display" GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR="$tmp" \
    GIO_USE_VFS=local gjs -m tests/prefs/test-prefs.js
