#!/bin/bash
# Glassdesk installer. Everything is user-level: no system files change, so Ubuntu updates are unaffected.
# Usage: installer/install.sh [--profile PATH] [--dry-run]
set -euo pipefail
GD_ROOT="${GD_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
source "$GD_ROOT/installer/lib/common.sh"
source "$GD_ROOT/installer/lib/profile.sh"
source "$GD_ROOT/installer/lib/state.sh"

profile=
while [ $# -gt 0 ]; do
    case $1 in
        --profile) profile=${2:?--profile needs a path}; shift 2 ;;
        --dry-run) export GD_DRY_RUN=1; shift ;;
        -h|--help) sed -n '2,3p' "$0" | sed 's/^# //'; exit 0 ;;
        *) die "unknown option $1 (try --help)" ;;
    esac
done

profile_load "$GD_ROOT/profiles/default.conf"
[ -n "$profile" ] && profile_load "$profile"
is_dry_run && log "Dry run: nothing will be changed."

for step in "$GD_ROOT"/installer/steps/*.sh; do
    [ -e "$step" ] || continue
    unset -f step_run
    source "$step"
    log "== $(basename "$step" .sh)"
    step_run
done
log "Done. Log out and back in to load the new shell theme and extension."
