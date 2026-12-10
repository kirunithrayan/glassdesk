# Window buttons like the Claude desktop app's (soft grey discs, thin symbols) for GTK 3, GTK 4 and
# Firefox, when the profile sets desktop.window-buttons=claude. Every file goes through state_put_file,
# so uninstall puts back exactly what was there. Runs after 85-appearance, which may link the GTK 4 theme.
# shellcheck shell=bash

_WB_MARK='Glassdesk: theme, then Claude-style window buttons'

_wb_gtk3() { # src tmp
    local src=$1 tmp=$2 g3="$HOME/.config/gtk-3.0" n line
    for n in minimize maximize restore close; do
        # .svg.css: snap apps may read only .css files in this folder
        state_put_file "$src/$n.svg" "$g3/glassdesk-$n.svg.css"
    done
    _wb_fill "$src/gtk3.css" > "$tmp/gtk3.css"
    state_put_file "$tmp/gtk3.css" "$g3/glassdesk-buttons.css"
    line="@import url(\"file://$g3/glassdesk-buttons.css\");"
    [ -f "$g3/gtk.css" ] && [ ! -L "$g3/gtk.css" ] && grep -qF "$line" "$g3/gtk.css" && return 0
    # first: CSS wants @import before any other rule
    {
        printf '/* Glassdesk: Claude-style window buttons */\n%s\n' "$line"
        if [ -L "$g3/gtk.css" ]; then
            # a link (dotfiles, a theme): import its target, so later edits there still count
            printf '@import url("file://%s");\n' "$(readlink -f "$g3/gtk.css")"
        elif [ -f "$g3/gtk.css" ]; then
            cat "$g3/gtk.css"
        fi
    } > "$tmp/gtk.css"
    state_put_file "$tmp/gtk.css" "$g3/gtk.css"
}

_wb_fill() { # template: prints it with @GTK3@ set to this home's GTK 3 folder
    local g3 esc
    g3="$HOME/.config/gtk-3.0"
    esc=$(printf '%s' "$g3" | sed 's/[&|\\]/\\&/g')
    sed "s|@GTK3@|$esc|g" "$1"
}

_wb_gtk4() { # src tmp
    local src=$1 tmp=$2 g3="$HOME/.config/gtk-3.0" g4="$HOME/.config/gtk-4.0" f dest base
    _wb_fill "$src/gtk4.css" > "$tmp/gtk4.css"
    state_put_file "$tmp/gtk4.css" "$g4/glassdesk-buttons-gtk4.css"
    for f in gtk gtk-dark; do
        dest="$g4/$f.css" base=
        if [ -f "$dest" ] && grep -qF "$_WB_MARK" "$dest"; then
            base=$(sed -n 's|^@import url("\(.*\)"); /\* theme \*/$|\1|p' "$dest")
        elif [ -L "$dest" ]; then
            base="file://$(readlink -f "$dest")"
        elif [ -f "$dest" ]; then
            state_put_file "$dest" "$g4/glassdesk-base-$f.css"
            base="file://$g4/glassdesk-base-$f.css"
        fi
        {
            printf '/* %s. */\n' "$_WB_MARK"
            [ -n "$base" ] && printf '@import url("%s"); /* theme */\n' "$base"
            printf '@import url("file://%s/glassdesk-buttons-gtk4.css");\n' "$g4"
        } > "$tmp/$f.css"
        state_put_file "$tmp/$f.css" "$dest"
    done
}

_wb_firefox_profile() { # firefox-dir: prints the default profile folder, if any
    python3 - "$1" <<'EOF'
import configparser, os, sys
d = sys.argv[1]
c = configparser.ConfigParser(strict=False, interpolation=None)
c.read(os.path.join(d, "profiles.ini"))
def path(sec):
    p = sec.get("Path")
    if not p:
        return None
    return os.path.join(d, p) if sec.get("IsRelative", "1") == "1" else p
pick = None
for s in c.sections():  # several installs (ESR, Nightly) may share a folder: take the first that exists
    if s.startswith("Install") and c[s].get("Default"):
        p = os.path.join(d, c[s]["Default"])  # an absolute Default stays absolute
        if os.path.isdir(p):
            pick = p
            break
if not pick:
    profiles = [c[s] for s in c.sections() if s.startswith("Profile")]
    chosen = [p for p in profiles if p.get("Default") == "1"] or profiles
    pick = path(chosen[0]) if chosen else None
if pick:
    print(pick)
EOF
}

_wb_firefox() { # src tmp
    local src=$1 tmp=$2 dir prof pref
    pref='user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);'
    for dir in "$HOME/snap/firefox/common/.mozilla/firefox" "$HOME/.mozilla/firefox"; do
        [ -f "$dir/profiles.ini" ] || continue
        prof=$(_wb_firefox_profile "$dir")
        [ -n "$prof" ] && [ -d "$prof" ] || { warn "no Firefox profile found in $dir; Firefox buttons skipped"; continue; }
        # Only userChrome.css is recorded, so uninstall never touches anything else you keep in chrome/.
        # On a reinstall our block (always last) is dropped first, so your own rules above it stay.
        {
            [ -f "$prof/chrome/userChrome.css" ] && sed '/Glassdesk: window buttons/,$d' "$prof/chrome/userChrome.css"
            cat "$src/firefox-userChrome.css"
        } > "$tmp/userChrome.css"
        state_put_file "$tmp/userChrome.css" "$prof/chrome/userChrome.css"
        if ! { [ -f "$prof/user.js" ] && grep -qF "$pref" "$prof/user.js"; }; then
            { [ -f "$prof/user.js" ] && cat "$prof/user.js"; printf '%s\n' "$pref"; } > "$tmp/user.js"
            state_put_file "$tmp/user.js" "$prof/user.js"
        fi
        log "Firefox window buttons set in $prof (restart Firefox to see them)"
    done
}

step_run() {
    profile_has desktop.window-buttons || return 0
    local style src tmp
    style=$(profile_get desktop.window-buttons)
    case $style in
        claude) ;;
        theme) return 0 ;;
        *) warn "desktop.window-buttons '$style' is not claude or theme; left unchanged"; return 0 ;;
    esac
    src="$GD_ROOT/theme/window-buttons"
    tmp=$(mktemp -d)
    _wb_gtk3 "$src" "$tmp"
    _wb_gtk4 "$src" "$tmp"
    _wb_firefox "$src" "$tmp"
    rm -rf "$tmp"
    log "window buttons: open apps change when restarted; X11 title bars after you log out and in"
}
