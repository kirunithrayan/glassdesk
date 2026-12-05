#!/bin/bash
# Removes Glassdesk and puts back every setting and file it changed, unless you changed it yourself since.
set -euo pipefail
GD_ROOT="${GD_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
source "$GD_ROOT/installer/lib/common.sh"
source "$GD_ROOT/installer/lib/state.sh"
for arg in "$@"; do
    case "$arg" in
        --dry-run) export GD_DRY_RUN=1 ;;
        *) die "unknown option: $arg (the only option is --dry-run)" ;;
    esac
done

state_revert
run rm -rf "$GD_EXT_DIR/$GD_UUID" "$HOME/.themes/Glassdesk-Dark"

# Autostart entries the installer retired go back where they were.
if [ -d "$GD_DATA/retired" ]; then
    for f in "$GD_DATA/retired"/*.desktop; do
        [ -e "$f" ] || continue
        run mkdir -p "$HOME/.config/autostart"
        run mv "$f" "$HOME/.config/autostart/"
    done
fi
is_dry_run || rm -rf "$GD_DATA/state"
log "Glassdesk removed. Your original settings backup stays in $GD_DATA/backups."
log "Log out and back in to finish."
