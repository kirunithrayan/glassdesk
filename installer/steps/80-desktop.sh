# Dock, window buttons, accent colour, light/dark style, wallpaper, desktop icons, Xwayland scaling,
# mutter experimental features.
# Only keys the profile sets are touched.
# shellcheck shell=bash
_str() { printf "'%s'" "$(printf '%s' "$1" | sed "s/\\\\/\\\\\\\\/g; s/'/\\\\'/g")"; }

step_run() {
    local dock=org.gnome.shell.extensions.dash-to-dock
    profile_has dock.position && state_set $dock dock-position "$(_str "$(profile_get dock.position)")"
    if profile_has dock.autohide; then
        [ "$(profile_get dock.autohide)" = true ] && state_set $dock dock-fixed false || state_set $dock dock-fixed true
    fi
    profile_has dock.extend && state_set $dock extend-height "$(profile_get dock.extend)"
    profile_has dock.icon-size && state_set $dock dash-max-icon-size "$(profile_get dock.icon-size)"
    if profile_has dock.background; then
        state_set $dock custom-background-color true
        state_set $dock background-color "$(_str "$(profile_get dock.background)")"
    fi
    if profile_has dock.opacity; then
        state_set $dock transparency-mode "'FIXED'"
        state_set $dock background-opacity "$(profile_get dock.opacity)"
    fi
    profile_has xwayland.scaling-factor &&
        state_set org.gnome.mutter.wayland xwayland-scaling-factor "$(profile_get xwayland.scaling-factor)"
    if profile_has mutter.experimental-features; then
        local feature
        while IFS= read -r feature || [ -n "$feature" ]; do
            [ -n "$feature" ] && state_list_add org.gnome.mutter experimental-features "$feature"
        done < <(printf '%s' "$(profile_get mutter.experimental-features)" | tr ',' '\n' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
    fi
    profile_has desktop.button-layout &&
        state_set org.gnome.desktop.wm.preferences button-layout "$(_str "$(profile_get desktop.button-layout)")"
    profile_has desktop.accent-color &&
        state_set org.gnome.desktop.interface accent-color "$(_str "$(profile_get desktop.accent-color)")"
    profile_has desktop.color-scheme &&
        state_set org.gnome.desktop.interface color-scheme "$(_str "$(profile_get desktop.color-scheme)")"
    if profile_has desktop.wallpaper; then
        local src dest uri
        src=$(profile_path desktop.wallpaper)
        if [ -f "$src" ]; then
            dest="$GD_DATA/wallpapers/$(basename "$src")" # a copy, so the profile folder can move
            state_put_file "$src" "$dest"
            uri=$(python3 -c 'import pathlib, sys; print(pathlib.Path(sys.argv[1]).as_uri())' "$dest")
            state_set org.gnome.desktop.background picture-uri "$(_str "$uri")"
            state_set org.gnome.desktop.background picture-uri-dark "$(_str "$uri")"
        else
            warn "wallpaper $src not found; wallpaper unchanged"
        fi
    fi
    if profile_has desktop.icons; then
        if [ "$(profile_get desktop.icons)" = false ]; then
            state_list_remove org.gnome.shell enabled-extensions ding@rastersoft.com
            state_list_add org.gnome.shell disabled-extensions ding@rastersoft.com
        else
            state_list_remove org.gnome.shell disabled-extensions ding@rastersoft.com
        fi
    fi
    return 0
}
