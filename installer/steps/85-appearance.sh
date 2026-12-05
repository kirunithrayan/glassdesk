# GTK, icon and cursor themes from git, installed for this user only. Skipped when already installed.
# shellcheck shell=bash
_theme_present() { # kind name
    case $1 in
        gtk) [ -d "$HOME/.themes/$2" ] || [ -d "$HOME/.local/share/themes/$2" ] || [ -d "/usr/share/themes/$2" ] ;;
        *) [ -d "$HOME/.icons/$2" ] || [ -d "$HOME/.local/share/icons/$2" ] || [ -d "/usr/share/icons/$2" ] ;;
    esac
}

step_run() {
    local kind name git ref install src key
    for kind in gtk icons cursor; do
        profile_has "$kind.git" || continue
        name=$(profile_get "$kind.name") git=$(profile_get "$kind.git") ref=$(profile_get "$kind.ref") install=$(profile_get "$kind.install")
        [ -n "$name" ] || { warn "$kind.git is set but $kind.name is not; skipped"; continue; }
        if _theme_present "$kind" "$name"; then
            log "$kind theme $name already installed"
        else
            src="$GD_DATA/src/$kind"
            run rm -rf "$src"
            run git clone --quiet "$git" "$src" || { warn "could not download $git; $kind theme skipped"; continue; }
            [ -n "$ref" ] && { run git -C "$src" checkout --quiet "$ref" || { warn "no $ref in $git"; continue; }; }
            if [ -n "$install" ]; then
                log "+ (cd $src && $install)"
                is_dry_run || (cd "$src" && bash -c "$install") || { warn "$kind theme install failed"; continue; }
            fi
        fi
        case $kind in gtk) key=gtk-theme ;; icons) key=icon-theme ;; cursor) key=cursor-theme ;; esac
        state_set org.gnome.desktop.interface "$key" "'$name'"
    done
    return 0
}
