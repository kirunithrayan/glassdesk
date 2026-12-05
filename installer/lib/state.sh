# Recorded changes, so uninstall can put back exactly what Glassdesk changed and nothing else.
# keys.tsv:  schema<TAB>key<TAB>schemadir<TAB>original<TAB>new
# files.tsv: dest<TAB>backup ("-" when dest did not exist before)
# lists.tsv: schema<TAB>key<TAB>schemadir<TAB>add|remove<TAB>item  (string-list keys such as enabled-extensions)
# Sourced, not run.
# shellcheck shell=bash

_state_dir() { printf '%s\n' "$GD_DATA/state"; }

_gs() { # _gs SCHEMADIR gsettings-args...
    local dir=$1; shift
    if [ -n "$dir" ] && [ "$dir" != - ]; then gsettings --schemadir "$dir" "$@"; else gsettings "$@"; fi
}

# state_set SCHEMA KEY VALUE [SCHEMADIR]
state_set() {
    local schema=$1 key=$2 value=$3 dir=${4:--} file current
    file="$(_state_dir)/keys.tsv"
    if is_dry_run; then
        printf '+ gsettings%s set %s %s %s\n' "$([ "$dir" != - ] && printf ' --schemadir %s' "$dir")" "$schema" "$key" "$value"
        return 0
    fi
    mkdir -p "$(_state_dir)"
    touch "$file"
    current=$(_gs "$dir" get "$schema" "$key") || { warn "cannot read $schema $key; not changed"; return 0; }
    _gs "$dir" set "$schema" "$key" "$value" || { warn "cannot set $schema $key"; return 0; }
    local now
    now=$(_gs "$dir" get "$schema" "$key")
    if awk -F'\t' -v s="$schema" -v k="$key" '$1 == s && $2 == k { found=1 } END { exit !found }' "$file"; then
        awk -F'\t' -v OFS='\t' -v s="$schema" -v k="$key" -v n="$now" \
            '$1 == s && $2 == k { $5 = n } { print }' "$file" > "$file.tmp" && mv "$file.tmp" "$file"
    else
        printf '%s\t%s\t%s\t%s\t%s\n' "$schema" "$key" "$dir" "$current" "$now" >> "$file"
    fi
}

# state_put_file SRC DEST: copies a file or folder into place, backing up what was there the first time.
state_put_file() {
    local src=$1 dest=$2 file backup
    file="$(_state_dir)/files.tsv"
    if is_dry_run; then
        printf '+ copy %s -> %s\n' "$src" "$dest"
        return 0
    fi
    mkdir -p "$(_state_dir)/files" "$(dirname "$dest")"
    touch "$file"
    if ! awk -F'\t' -v d="$dest" '$1 == d { found=1 } END { exit !found }' "$file"; then
        backup=-
        if [ -e "$dest" ] || [ -L "$dest" ]; then
            backup="$(_state_dir)/files/$(date +%s%N)-$(basename "$dest")"
            cp -a "$dest" "$backup"
        fi
        printf '%s\t%s\n' "$dest" "$backup" >> "$file"
    fi
    rm -rf "$dest"
    cp -a "$src" "$dest"
}

# _list_edit add|remove ITEM: reads a GVariant string list on stdin, prints the edited list.
_list_edit() {
    python3 -c '
import ast, sys
op, item = sys.argv[1], sys.argv[2]
text = sys.stdin.read().strip()
if text.startswith("@as"):
    text = text[3:].strip()
items = [] if text in ("", "\x27\x27") else list(ast.literal_eval(text))
if op == "add" and item not in items:
    items.append(item)
if op == "remove":
    items = [i for i in items if i != item]
print("[" + ", ".join("\x27%s\x27" % i.replace("\\", "\\\\").replace("\x27", "\\\x27") for i in items) + "]" if items else "@as []")
' "$1" "$2"
}

_list_has() { # _list_has ITEM < list
    python3 -c '
import ast, sys
text = sys.stdin.read().strip()
if text.startswith("@as"):
    text = text[3:].strip()
items = [] if text in ("", "\x27\x27") else list(ast.literal_eval(text))
sys.exit(0 if sys.argv[1] in items else 1)
' "$1"
}

# state_list_add / state_list_remove SCHEMA KEY ITEM [SCHEMADIR]: add an item to (or take one out of) a
# string-list key. Only a real change is recorded, so uninstall takes back exactly that item and leaves
# the rest of the list, including your own later changes, alone.
_state_list() {
    local op=$1 schema=$2 key=$3 item=$4 dir=${5:--} file current
    file="$(_state_dir)/lists.tsv"
    current=$(_gs "$dir" get "$schema" "$key" 2>/dev/null) || current="@as []"
    if [ "$op" = add ] && printf '%s' "$current" | _list_has "$item"; then return 0; fi
    if [ "$op" = remove ] && ! printf '%s' "$current" | _list_has "$item"; then return 0; fi
    if is_dry_run; then
        if [ "$op" = add ]; then log "+ add $item to $schema $key"; else log "+ remove $item from $schema $key"; fi
        return 0
    fi
    _gs "$dir" set "$schema" "$key" "$(printf '%s' "$current" | _list_edit "$op" "$item")" || { warn "cannot set $schema $key"; return 0; }
    mkdir -p "$(_state_dir)"
    printf '%s\t%s\t%s\t%s\t%s\n' "$schema" "$key" "$dir" "$op" "$item" >> "$file"
}
state_list_add() { _state_list add "$@"; }
state_list_remove() { _state_list remove "$@"; }

# state_revert: puts back recorded keys (unless you changed them since), list items and files.
state_revert() {
    local dir file schema key sdir original new current op item
    dir=$(_state_dir)
    file="$dir/lists.tsv"
    if [ -f "$file" ]; then
        tac "$file" | while IFS=$'\t' read -r schema key sdir op item; do
            [ -n "$item" ] && [ -n "$sdir" ] || continue
            current=$(_gs "$sdir" get "$schema" "$key" 2>/dev/null) || continue
            local undo=add
            [ "$op" = add ] && undo=remove
            if is_dry_run; then
                log "+ $undo $item ($schema $key)"
            else
                _gs "$sdir" set "$schema" "$key" "$(printf '%s' "$current" | _list_edit "$undo" "$item")" ||
                    warn "cannot restore $schema $key"
            fi
        done
    fi
    file="$dir/keys.tsv"
    if [ -f "$file" ]; then
        while IFS=$'\t' read -r schema key sdir original new; do
            [ -n "$schema" ] && [ -n "$key" ] && [ -n "${new+x}" ] && [ -n "$sdir" ] || continue
            current=$(_gs "$sdir" get "$schema" "$key" 2>/dev/null) || { log "skipped $schema $key (schema not installed)"; continue; }
            if [ "$current" = "$new" ]; then
                if is_dry_run; then
                    log "+ gsettings set $schema $key $original"
                else
                    _gs "$sdir" set "$schema" "$key" "$original" || warn "cannot restore $schema $key"
                fi
            else
                log "kept your change to $schema $key ($current)"
            fi
        done < "$file"
    fi
    file="$dir/files.tsv"
    if [ -f "$file" ]; then
        # newest first, so nested changes unwind in reverse
        tac "$file" | while IFS=$'\t' read -r dest backup; do
            [ -n "$dest" ] && [ -n "$backup" ] || continue
            if is_dry_run; then
                log "+ restore $dest"
                continue
            fi
            rm -rf "$dest"
            if [ "$backup" != - ] && { [ -e "$backup" ] || [ -L "$backup" ]; }; then
                cp -a "$backup" "$dest"
            fi
        done
    fi
}
