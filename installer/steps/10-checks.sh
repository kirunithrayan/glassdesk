# Checks this is the system Glassdesk is made for, and that the tools it needs are there.
# shellcheck shell=bash
step_run() {
    local os_release=${GD_OS_RELEASE:-/etc/os-release} version major
    version=$(. "$os_release" 2>/dev/null; printf '%s' "${VERSION_ID:-}")
    [ "$version" = 26.04 ] || die "Glassdesk needs Ubuntu 26.04 (this is ${version:-unknown})"
    major=$(gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9]*\).*/\1/p')
    [ "$major" = 50 ] || die "Glassdesk needs GNOME 50 (found ${major:-no GNOME Shell})"
    if ! python3 -c 'import PIL' 2>/dev/null; then
        if is_dry_run; then
            log "+ sudo apt install python3-pil"
            return 0
        fi
        local answer
        read -r -p "The overview blur needs python3-pil. Install it now with 'sudo apt install python3-pil'? [y/N] " answer
        [[ $answer =~ ^[Yy] ]] || die "python3-pil is needed; install it and run the installer again"
        sudo apt install -y python3-pil || die "could not install python3-pil"
    fi
    log "Ubuntu $version, GNOME $major: OK"
}
