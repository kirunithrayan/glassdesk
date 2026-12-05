# Other extensions: installs User Themes, Blur My Shell and the profile's extras from extensions.gnome.org
# (GNOME asks you to confirm each), and turns off the ones the profile lists.
# shellcheck shell=bash
_ext_installed() {
    [ -d "$GD_EXT_DIR/$1" ] || [ -d "/usr/share/gnome-shell/extensions/$1" ]
}

_split_list() { printf '%s' "$1" | tr ',' '\n' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -v '^$' || true; }

step_run() {
    local uuid result
    local wanted=(user-theme@gnome-shell-extensions.gcampax.github.com blur-my-shell@aunetx)
    mapfile -t -O "${#wanted[@]}" wanted < <(_split_list "$(profile_get extensions.install)")
    for uuid in "${wanted[@]}"; do
        if ! _ext_installed "$uuid"; then
            if is_dry_run; then
                log "+ gdbus call ... InstallRemoteExtension $uuid"
            else
                log "Asking GNOME to install $uuid (confirm in the dialog)…"
                result=$(gdbus call --session --dest org.gnome.Shell.Extensions --object-path /org/gnome/Shell/Extensions \
                    --method org.gnome.Shell.Extensions.InstallRemoteExtension "$uuid" 2>&1) || result="failed: $result"
                if [[ $result != *successful* ]]; then
                    warn "$uuid was not installed ($result); continuing without it"
                    continue
                fi
            fi
        fi
        state_list_remove org.gnome.shell disabled-extensions "$uuid"
        state_list_add org.gnome.shell enabled-extensions "$uuid"
    done

    local off=()
    _ext_installed transparent-top-bar@ftpix.com && off+=(transparent-top-bar@ftpix.com) # the theme does this now
    mapfile -t -O "${#off[@]}" off < <(_split_list "$(profile_get extensions.disable)")
    mapfile -t off < <(printf "%s\n" "${off[@]}" | awk 'NF && !seen[$0]++')
    for uuid in "${off[@]}"; do
        state_list_remove org.gnome.shell enabled-extensions "$uuid"
        state_list_add org.gnome.shell disabled-extensions "$uuid"
    done

    local name
    while IFS= read -r name; do
        [ -e "$HOME/.config/autostart/$name" ] || continue
        run mkdir -p "$GD_DATA/retired"
        run mv "$HOME/.config/autostart/$name" "$GD_DATA/retired/"
    done < <(_split_list "$(profile_get autostart.disable)")
}
