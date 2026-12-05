#!/bin/bash
# Checks that Glassdesk's widgets don't slow down opening and closing the overview: measures with the
# widgets on and off, and passes when "on" is at most 3 ms slower. Takes about a minute; the overview
# opens and closes by itself meanwhile, so don't use the computer until it finishes.
# Usage: bash tools/perf-check.sh [--rounds N]
set -eu
cd "$(dirname "$0")/.."
rounds=10
[ "${1:-}" = --rounds ] && rounds=$2
schema=org.gnome.shell.extensions.glassdesk
dir="${GD_EXT_DIR:-$HOME/.local/share/gnome-shell/extensions}/glassdesk@kirunithrayan.github.io/schemas"
gs() { gsettings --schemadir "$dir" "$@"; }
original=$(gs get $schema show-widgets)
tmp=$(mktemp -d)
trap 'gs set $schema show-widgets "$original"; rm -rf "$tmp"' EXIT

measure() { # measure on|off
    gs set $schema show-widgets "$([ "$1" = on ] && echo true || echo false)"
    sleep 2
    gnome-session-inhibit --inhibit idle --reason "Glassdesk performance check" \
        python3 tools/overview-stall-probe.py --rounds "$rounds" > "$tmp/$1.json"
    echo "widgets $1: $(cat "$tmp/$1.json")"
}
measure on
measure off
python3 tools/overview-stall-probe.py --compare "$tmp/on.json" "$tmp/off.json" --margin 3
