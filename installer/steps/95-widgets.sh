# Puts the profile's widgets on the desktop — unless you already have your own widget list.
# shellcheck shell=bash
step_run() {
    profile_has widgets.file || return 0
    local file dir current json
    file=$(profile_path widgets.file)
    dir="$GD_EXT_DIR/$GD_UUID/schemas"
    if ! json=$(python3 -c 'import json, sys; d = json.load(open(sys.argv[1])); assert isinstance(d, list); print(json.dumps(d))' "$file" 2>/dev/null); then
        warn "widgets file $file is missing or not valid JSON (a list); widgets unchanged"
        return 0
    fi
    # Ours only while it still holds exactly what Glassdesk last wrote; a list you edited since is yours.
    # Read-only, so the dry run checks too.
    current=$(gsettings --schemadir "$dir" get org.gnome.shell.extensions.glassdesk widgets 2>/dev/null || echo "''")
    local written=
    [ -f "$GD_DATA/state/keys.tsv" ] && written=$(awk -F'\t' \
        '$1 == "org.gnome.shell.extensions.glassdesk" && $2 == "widgets" { print $5; exit }' "$GD_DATA/state/keys.tsv")
    if [ "$current" != "'[]'" ] && [ "$current" != "''" ] && [ "$current" != "$written" ]; then
        log "keeping your own widget list"
        return 0
    fi
    state_set org.gnome.shell.extensions.glassdesk widgets "$(python3 -c 'import sys; s = sys.argv[1]; print("\x27" + s.replace("\\", "\\\\").replace("\x27", "\\\x27") + "\x27")' "$json")" "$dir"
}
