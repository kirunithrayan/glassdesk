# Saves all current settings once, before Glassdesk changes anything (a safety net; uninstall does not need it).
# shellcheck shell=bash
step_run() {
    local dir="$GD_DATA/backups/original"
    if [ -e "$dir/dconf.ini" ]; then
        log "settings backup already taken: $dir/dconf.ini"
        return 0
    fi
    if is_dry_run; then
        log "+ dconf dump / > $dir/dconf.ini"
        return 0
    fi
    mkdir -p "$dir"
    dconf dump / > "$dir/dconf.ini"
    log "settings backup: $dir/dconf.ini"
}
