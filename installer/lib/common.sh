# Shared helpers for the Glassdesk installer. Sourced, not run.
# shellcheck shell=bash

GD_DATA="${GD_DATA:-$HOME/.local/share/glassdesk}"
GD_UUID=glassdesk@kirunithrayan.github.io
GD_EXT_DIR="${GD_EXT_DIR:-$HOME/.local/share/gnome-shell/extensions}"

log() { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

is_dry_run() { [ "${GD_DRY_RUN:-0}" = 1 ]; }

# Prints a command, then runs it unless this is a dry run.
run() {
    printf '+ %s\n' "$*"
    is_dry_run || "$@"
}

# expand_path PATH DIR: "~/x" -> $HOME/x, a relative path -> DIR/path, absolute stays.
expand_path() {
    local p=$1 dir=$2
    case $p in
        "~") printf '%s\n' "$HOME" ;;
        "~/"*) printf '%s\n' "$HOME/${p#\~/}" ;;
        /*) printf '%s\n' "$p" ;;
        *) printf '%s\n' "$dir/$p" ;;
    esac
}

ext_schemadir() { # the schemas folder of an installed extension, or "-" (globally installed schema)
    local d
    for d in "$GD_EXT_DIR/$1/schemas" "/usr/share/gnome-shell/extensions/$1/schemas"; do
        [ -d "$d" ] && { printf '%s\n' "$d"; return; }
    done
    printf -- '-\n'
}
