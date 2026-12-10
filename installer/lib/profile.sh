# Profiles: KEY=value files. A later profile overrides an earlier one. Sourced, not run.
# shellcheck shell=bash

# Every key a profile may set (see docs/writing-a-profile.md).
PROFILE_KEYS=(
    theme.shell overview.mode
    blur.overview blur.dock blur.panel blur.popups blur.appfolders blur.lockscreen blur.power-saver-pause
    blur.window-list blur.coverflow blur.screenshot
    dock.position dock.autohide dock.extend dock.icon-size dock.background dock.opacity
    extensions.install extensions.disable autostart.disable
    xwayland.scaling-factor mutter.experimental-features desktop.button-layout desktop.accent-color desktop.color-scheme desktop.wallpaper desktop.icons desktop.window-buttons
    gtk.name gtk.git gtk.ref gtk.install
    icons.name icons.git icons.ref icons.install
    cursor.name cursor.git cursor.ref cursor.install
    widgets.file
    popup.power-mode
)

declare -gA PROFILE=()
declare -gA PROFILE_DIR=() # key -> folder of the profile that set it (for relative paths)

_is_profile_key() {
    local k
    for k in "${PROFILE_KEYS[@]}"; do [ "$k" = "$1" ] && return 0; done
    return 1
}

profile_load() {
    local file=$1 dir line key value n=0
    [ -r "$file" ] || die "cannot read profile $file"
    dir=$(cd "$(dirname "$file")" && pwd)
    while IFS= read -r line || [ -n "$line" ]; do
        n=$((n + 1))
        line=${line%$'\r'}
        [[ $line =~ ^[[:space:]]*(#|$) ]] && continue
        if [[ $line != *=* ]]; then
            warn "$file:$n: not KEY=value, ignored"
            continue
        fi
        key=${line%%=*} value=${line#*=}
        key=$(printf '%s' "$key" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
        value=$(printf '%s' "$value" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
        if ! _is_profile_key "$key"; then
            warn "$file:$n: unknown key '$key', ignored"
            continue
        fi
        PROFILE[$key]=$value
        PROFILE_DIR[$key]=$dir
    done < "$file"
}

# profile_get KEY DEFAULT
profile_get() {
    if [ -n "${PROFILE[$1]+set}" ]; then printf '%s\n' "${PROFILE[$1]}"; else printf '%s\n' "${2:-}"; fi
}

profile_has() { [ -n "${PROFILE[$1]+set}" ] && [ -n "${PROFILE[$1]}" ]; }

# profile_path KEY: the key's value as a path, relative to the profile that set it.
profile_path() {
    profile_has "$1" || return 0
    expand_path "${PROFILE[$1]}" "${PROFILE_DIR[$1]}"
}
