#!/bin/bash
# Try Glassdesk in a window: a nested GNOME Shell with this checkout's extension, in a throwaway
# home and XDG folders, so your real desktop, extensions and settings are untouched.
# Usage: bash tools/devkit.sh            (close the window to stop)
# While it runs, change its settings from another terminal with the command it prints.
set -eu
cd "$(dirname "$0")/.."
uuid=glassdesk@kirunithrayan.github.io
tmp=$(mktemp -d "${TMPDIR:-/tmp}/glassdesk-devkit.XXXXXX")
trap 'rm -rf "$tmp"' EXIT

export HOME="$tmp/home" XDG_CONFIG_HOME="$tmp/config" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache" XDG_STATE_HOME="$tmp/state"
ext="$XDG_DATA_HOME/gnome-shell/extensions/$uuid"
mkdir -p "$ext" "$HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
cp -r extension/. "$ext/"
glib-compile-schemas "$ext/schemas"

export GD_DEVKIT_TMP="$tmp" GD_UUID="$uuid"
dbus-run-session -- bash -c '
    echo "$DBUS_SESSION_BUS_ADDRESS" > "$GD_DEVKIT_TMP/bus"
    gsettings set org.gnome.shell disable-user-extensions false
    gsettings set org.gnome.shell enabled-extensions "[\"$GD_UUID\"]"
    gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
    echo
    echo "Glassdesk devkit running. To change its settings from another terminal:"
    echo "  DBUS_SESSION_BUS_ADDRESS=$(cat "$GD_DEVKIT_TMP/bus") XDG_CONFIG_HOME=$XDG_CONFIG_HOME \\"
    echo "    gsettings --schemadir $XDG_DATA_HOME/gnome-shell/extensions/$GD_UUID/schemas \\"
    echo "    set org.gnome.shell.extensions.glassdesk widgets '"'"'[...]'"'"'"
    echo
    exec gnome-shell --devkit --wayland
'
