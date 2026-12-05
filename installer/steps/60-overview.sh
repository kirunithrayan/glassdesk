# Makes the blurred overview background from the wallpaper (pre-blurred mode), or leaves the overview
# to Blur My Shell (live-blur mode).
# shellcheck shell=bash
_current_wallpaper() {
    local key=picture-uri uri
    [ "$(gsettings get org.gnome.desktop.interface color-scheme)" = "'prefer-dark'" ] && key=picture-uri-dark
    uri=$(gsettings get org.gnome.desktop.background "$key" | sed "s/^'//; s/'$//")
    [ -z "$uri" ] && uri=$(gsettings get org.gnome.desktop.background picture-uri | sed "s/^'//; s/'$//")
    case $uri in file://*) python3 -c 'import sys, urllib.parse; print(urllib.parse.unquote(sys.argv[1][7:]))' "$uri" ;; esac
}

step_run() {
    local ext="$GD_EXT_DIR/$GD_UUID" mode src
    mode=$(profile_get overview.mode pre-blurred)
    if [ "$mode" = live-blur ]; then
        state_set org.gnome.shell.extensions.glassdesk follow-wallpaper false "$ext/schemas"
        log "overview: live blur (Blur My Shell)"
        return 0
    fi
    [ "$mode" = pre-blurred ] || warn "overview.mode '$mode' is not pre-blurred or live-blur; using pre-blurred"
    src=$(profile_path desktop.wallpaper)
    [ -n "$src" ] || src=$(_current_wallpaper)
    if [ -z "$src" ] || [ ! -f "$src" ]; then
        warn "no wallpaper file found; the overview stays dark until you pick one"
        return 0
    fi
    run python3 "$GD_ROOT/extension/tools/blur-wallpaper.py" "$src" "$HOME/.themes/Glassdesk-Dark/gnome-shell/overview-blur.jpg" ||
        warn "could not blur $src; the overview stays dark until the wallpaper changes"
}
