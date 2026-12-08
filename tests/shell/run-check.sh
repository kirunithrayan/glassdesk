#!/bin/bash
# Runs one in-shell check: a real GNOME Shell, headless, with Glassdesk installed into a throwaway
# XDG home, so the desktop you are using and its settings are never touched.
# Usage: tests/shell/run-check.sh tests/shell/check-<name>.js
# The check script writes a JSON result {ok, failures, ...} to $GD_TEST_OUT; exit 0 when ok.
set -eu
cd "$(dirname "$0")/../.."
check=$(realpath "$1")
uuid=glassdesk@kirunithrayan.github.io
tmp=$(mktemp -d "${TMPDIR:-/tmp}/glassdesk-check.XXXXXX")
sysbus_pid=
trap '[ -n "$sysbus_pid" ] && kill "$sysbus_pid" 2>/dev/null; rm -rf "$tmp"' EXIT

export HOME="$tmp/home" XDG_CONFIG_HOME="$tmp/config" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache" XDG_STATE_HOME="$tmp/state"
# A private runtime dir, so the test shell can't reach the real session's keyring, Wayland or audio sockets.
export XDG_RUNTIME_DIR="$tmp/runtime"
mkdir -m 0700 "$XDG_RUNTIME_DIR"
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS
# Nor the real system bus (an empty private one instead): a check must never change the machine's
# power profile through power-profiles-daemon.
cat >"$tmp/system-bus.conf" <<EOF
<busconfig>
  <listen>unix:path=$tmp/system-bus</listen>
  <auth>EXTERNAL</auth>
  <policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy>
</busconfig>
EOF
sysbus_pid=$(dbus-daemon --config-file="$tmp/system-bus.conf" --fork --print-pid)
export DBUS_SYSTEM_BUS_ADDRESS="unix:path=$tmp/system-bus"
export GD_REPO="$PWD"
export GD_TEST_OUT="$tmp/result.json" GD_TEST_SHOTS="${GD_TEST_SHOTS:-$tmp}"
ext="$XDG_DATA_HOME/gnome-shell/extensions/$uuid"
mkdir -p "$ext" "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
cp -r extension/. "$ext/"
glib-compile-schemas "$ext/schemas"

dbus-run-session -- bash -c '
    gsettings set org.gnome.shell disable-user-extensions false
    gsettings set org.gnome.shell enabled-extensions "['"'$uuid'"']"
    gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
    timeout 120 gnome-shell --headless --virtual-monitor 1920x1080 --wayland --no-x11 \
        --automation-script="'"$check"'" >"$GD_TEST_SHOTS/shell.log" 2>&1 || true
' 2>"$GD_TEST_SHOTS/session.log" || true

if [ ! -s "$GD_TEST_OUT" ]; then
    echo "FAIL $(basename "$check"): no result (shell log tail below)"
    tail -20 "$GD_TEST_SHOTS/shell.log"
    exit 1
fi
python3 - "$GD_TEST_OUT" "$(basename "$check")" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
for f in r.get('failures', []):
    print(f"FAIL {sys.argv[2]}: {f}")
for n in r.get('passed', []):
    print(f"PASS {sys.argv[2]}: {n}")
sys.exit(0 if r.get('ok') else 1)
PY
