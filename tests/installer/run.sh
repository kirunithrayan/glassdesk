#!/bin/bash
# Installer tests: plain bash, a throwaway HOME, and fake system tools from tests/installer/fake-bin.
set -u
cd "$(dirname "$0")/../.."
ROOT=$PWD
passed=0 failed=0

# Runs one test function in a subshell with a fresh HOME and settings database.
t() {
    local name=$1 out
    out=$(
        set -e
        HOME=$(mktemp -d "${TMPDIR:-/tmp}/gd-inst.XXXXXX")
        export HOME GD_DATA="$HOME/.local/share/glassdesk" FAKE_GSETTINGS_DB="$HOME/gsettings.db"
        export PATH="$ROOT/tests/installer/fake-bin:$PATH" GD_ROOT="$ROOT"
        trap 'rm -rf "$HOME"' EXIT
        source "$ROOT/installer/lib/common.sh"
        source "$ROOT/installer/lib/profile.sh"
        source "$ROOT/installer/lib/state.sh"
        "$name"
    ) 2>&1
    if [ $? = 0 ]; then
        passed=$((passed + 1)); echo "PASS installer: $name"
    else
        failed=$((failed + 1)); echo "FAIL installer: $name"; echo "$out" | sed 's/^/     /' | tail -8
    fi
}

eq() { [ "$1" = "$2" ] || { echo "expected [$2], got [$1] ${3:-}"; return 1; }; }
gs() { gsettings get "$1" "$2"; }

profile_trims_comments_and_warns_on_unknown_keys() {
    printf '# a comment\n\n  blur.dock = false  \nnonsense=1\nblur.dock=false\n' > "$HOME/p.conf"
    local warnings
    warnings=$(profile_load "$HOME/p.conf" 2>&1 >/dev/null)
    profile_load "$HOME/p.conf" 2>/dev/null
    eq "$(profile_get blur.dock x)" false
    eq "$(echo "$warnings" | grep -c nonsense)" 1
    eq "$(profile_get blur.panel fallback)" fallback
}

later_profile_wins() {
    printf 'blur.dock=false\nblur.panel=false\n' > "$HOME/a.conf"
    printf 'blur.dock=true\n' > "$HOME/b.conf"
    profile_load "$HOME/a.conf"; profile_load "$HOME/b.conf"
    eq "$(profile_get blur.dock x)" true
    eq "$(profile_get blur.panel x)" false
}

profile_paths_are_relative_to_their_profile() {
    mkdir -p "$HOME/prof"
    printf 'widgets.file=w.json\ndesktop.wallpaper=~/pic.jpg\n' > "$HOME/prof/p.conf"
    profile_load "$HOME/prof/p.conf"
    eq "$(profile_path widgets.file)" "$HOME/prof/w.json"
    eq "$(profile_path desktop.wallpaper)" "$HOME/pic.jpg"
}

state_set_keeps_first_original() {
    gsettings set org.x k "'old'"
    state_set org.x k "'new'"
    state_set org.x k "'newer'"
    eq "$(gs org.x k)" "'newer'"
    eq "$(cut -f4 "$GD_DATA/state/keys.tsv")" "'old'"
    eq "$(wc -l < "$GD_DATA/state/keys.tsv")" 1
}

revert_restores_untouched_keys() {
    gsettings set org.x k "'old'"
    state_set org.x k "'new'"
    state_revert >/dev/null
    eq "$(gs org.x k)" "'old'"
}

revert_keeps_the_users_own_change() {
    gsettings set org.x k "'old'"
    state_set org.x k "'new'"
    gsettings set org.x k "'mine'"
    local out
    out=$(state_revert)
    eq "$(gs org.x k)" "'mine'"
    echo "$out" | grep -q "kept your change to org.x k"
}

state_set_with_schemadir_passes_it_on() {
    state_set org.y k true "$HOME/schemas"
    grep -q "$HOME/schemas" "$FAKE_GSETTINGS_DB.schemadirs"
    gsettings set org.y k false
    state_set org.y k true "$HOME/schemas"
    gsettings set org.y k true
    state_revert >/dev/null
    eq "$(gs org.y k)" "''"
}

put_file_then_revert_restores_original() {
    echo original > "$HOME/f.txt"; echo ours > "$HOME/src.txt"
    state_put_file "$HOME/src.txt" "$HOME/f.txt"
    eq "$(cat "$HOME/f.txt")" ours
    echo again > "$HOME/src.txt"
    state_put_file "$HOME/src.txt" "$HOME/f.txt"
    state_revert >/dev/null
    eq "$(cat "$HOME/f.txt")" original
}

put_new_folder_then_revert_removes_it() {
    mkdir -p "$HOME/srcdir/sub"; echo x > "$HOME/srcdir/sub/a"
    state_put_file "$HOME/srcdir" "$HOME/dest/thing"
    eq "$(cat "$HOME/dest/thing/sub/a")" x
    echo y > "$HOME/srcdir/sub/a"; mkdir -p "$HOME/dest/thing/stale"
    state_put_file "$HOME/srcdir" "$HOME/dest/thing"
    [ ! -e "$HOME/dest/thing/stale" ] || { echo "stale file kept"; return 1; }
    state_revert >/dev/null
    [ ! -e "$HOME/dest/thing" ] || { echo "folder not removed"; return 1; }
}

dry_run_changes_nothing() {
    gsettings set org.x k "'old'"
    echo hi > "$HOME/src.txt"
    local out
    out=$(GD_DRY_RUN=1 state_set org.x k "'new'"; GD_DRY_RUN=1 state_put_file "$HOME/src.txt" "$HOME/f.txt")
    eq "$(gs org.x k)" "'old'"
    [ ! -e "$HOME/f.txt" ] && [ ! -e "$GD_DATA/state/keys.tsv" ]
    echo "$out" | grep -q "gsettings set org.x k 'new'"
}

run_prints_and_obeys_dry_run() {
    local out
    out=$(GD_DRY_RUN=1 run touch "$HOME/made")
    [ ! -e "$HOME/made" ]
    echo "$out" | grep -q "touch $HOME/made"
    run touch "$HOME/made" >/dev/null
    [ -e "$HOME/made" ]
}

corrupt_state_line_is_skipped() {
    mkdir -p "$GD_DATA/state"
    printf 'garbage line without tabs\n' > "$GD_DATA/state/keys.tsv"
    gsettings set org.x k "'old'"
    state_set org.x k "'new'"
    state_revert >/dev/null
    eq "$(gs org.x k)" "'old'"
}

uninstall_reverts_and_removes() {
    gsettings set org.x k "'old'"
    state_set org.x k "'new'"
    mkdir -p "$HOME/.local/share/gnome-shell/extensions/glassdesk@kirunithrayan.github.io" "$HOME/.themes/Glassdesk-Dark"
    mkdir -p "$GD_DATA/retired"; echo "[Desktop Entry]" > "$GD_DATA/retired/conky.desktop"
    bash "$ROOT/installer/uninstall.sh" > "$HOME/out.txt"
    eq "$(gs org.x k)" "'old'"
    [ ! -e "$HOME/.local/share/gnome-shell/extensions/glassdesk@kirunithrayan.github.io" ]
    [ ! -e "$HOME/.themes/Glassdesk-Dark" ]
    [ -e "$HOME/.config/autostart/conky.desktop" ] || { echo "autostart entry not restored"; return 1; }
}


list_add_and_remove_revert_only_our_items() {
    gsettings set org.gnome.shell enabled-extensions "['a@x', 'b@x']"
    state_list_add org.gnome.shell enabled-extensions g@x
    state_list_add org.gnome.shell enabled-extensions a@x     # already there: not ours to undo
    state_list_remove org.gnome.shell enabled-extensions b@x
    eq "$(gs org.gnome.shell enabled-extensions)" "['a@x', 'g@x']"
    gsettings set org.gnome.shell enabled-extensions "['a@x', 'g@x', 'mine@x']"   # the user enables another
    state_revert >/dev/null
    eq "$(gs org.gnome.shell enabled-extensions)" "['a@x', 'mine@x', 'b@x']"
}

list_ops_on_an_unset_key() {
    state_list_add org.gnome.shell disabled-extensions d@x
    eq "$(gs org.gnome.shell disabled-extensions)" "['d@x']"
    state_revert >/dev/null
    eq "$(gs org.gnome.shell disabled-extensions)" "@as []"
}

dry_run_lists_only_real_changes() {
    gsettings set org.gnome.shell enabled-extensions "['a@x']"
    local out
    out=$(GD_DRY_RUN=1 state_list_add org.gnome.shell enabled-extensions a@x; GD_DRY_RUN=1 state_list_add org.gnome.shell enabled-extensions b@x)
    eq "$out" "+ add b@x to org.gnome.shell enabled-extensions"
}

new_blur_and_mutter_keys_apply_and_revert() {
    fake_os 26.04; seed_session
    gsettings set org.gnome.mutter experimental-features "['scale-monitor-framebuffer']"
    mkdir -p "$HOME/prof"
    printf 'blur.window-list=true\nblur.coverflow=false\nblur.screenshot=true\nmutter.experimental-features=scale-monitor-framebuffer, xwayland-native-scaling\n' > "$HOME/prof/p.conf"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q "unknown key" "$HOME/install.log" && { grep "unknown key" "$HOME/install.log"; return 1; }
    eq "$(gs org.gnome.shell.extensions.blur-my-shell.window-list blur)" true
    eq "$(gs org.gnome.shell.extensions.blur-my-shell.coverflow-alt-tab blur)" false
    eq "$(gs org.gnome.shell.extensions.blur-my-shell.screenshot blur)" true
    eq "$(gs org.gnome.mutter experimental-features)" "['scale-monitor-framebuffer', 'xwayland-native-scaling']"
    bash "$ROOT/installer/uninstall.sh" > /dev/null 2>&1
    eq "$(gs org.gnome.mutter experimental-features)" "['scale-monitor-framebuffer']"
}

an_extension_listed_twice_is_handled_once() {
    fake_os 26.04; seed_session
    mkdir -p "$HOME/prof"; printf 'extensions.disable=transparent-top-bar@ftpix.com\n' > "$HOME/prof/p.conf"
    eq "$(bash "$ROOT/installer/install.sh" --dry-run --profile "$HOME/prof/p.conf" 2>&1 | grep -c "remove transparent-top-bar")" 1
}

fake_os() { printf 'NAME="Ubuntu"\nVERSION_ID="%s"\n' "$1" > "$HOME/os-release"; export GD_OS_RELEASE="$HOME/os-release"; }

seed_session() {
    gsettings set org.gnome.shell enabled-extensions "['ubuntu-dock@ubuntu.com', 'transparent-top-bar@ftpix.com']"
    gsettings set org.gnome.shell disabled-extensions "['ding@rastersoft.com']"
    gsettings set org.gnome.desktop.interface color-scheme "'prefer-dark'"
    mkdir -p "$HOME/.local/share/gnome-shell/extensions/transparent-top-bar@ftpix.com"
    python3 -c "from PIL import Image; Image.new('RGB', (64, 36), (200, 30, 30)).save('$HOME/wall.png')"
    gsettings set org.gnome.desktop.background picture-uri-dark "'file://$HOME/wall.png'"
    cp "$FAKE_GSETTINGS_DB" "$HOME/db.before"
}

install_dry_run_prints_plan_and_changes_nothing() {
    fake_os 26.04; seed_session
    local out
    out=$(bash "$ROOT/installer/install.sh" --dry-run 2>&1)
    echo "$out" | grep -q "InstallRemoteExtension user-theme@gnome-shell-extensions.gcampax.github.com" || { echo "$out"; return 1; }
    echo "$out" | grep -q "InstallRemoteExtension blur-my-shell@aunetx"
    echo "$out" | grep -q "org.gnome.shell.extensions.user-theme name 'Glassdesk-Dark'"
    echo "$out" | grep -q "org.gnome.shell.extensions.blur-my-shell.dash-to-dock blur false"
    echo "$out" | grep -q "org.gnome.shell.extensions.blur-my-shell power-saver true"
    echo "$out" | grep -q "remove transparent-top-bar@ftpix.com from org.gnome.shell enabled-extensions"
    echo "$out" | grep -q "blur-wallpaper.py"
    cmp -s "$FAKE_GSETTINGS_DB" "$HOME/db.before" || { echo "settings changed in a dry run"; return 1; }
    [ ! -e "$GD_DATA" ] || { echo "GD_DATA created in a dry run"; return 1; }
    [ ! -e "$HOME/.themes" ] && [ ! -e "$HOME/.local/share/gnome-shell/extensions/glassdesk@kirunithrayan.github.io" ]
}

install_refuses_gnome_49() {
    fake_os 26.04; export FAKE_SHELL_VERSION=49.2
    local out
    if out=$(bash "$ROOT/installer/install.sh" --dry-run 2>&1); then echo "should fail"; return 1; fi
    echo "$out" | grep -q "needs GNOME 50"
}

install_refuses_other_ubuntu() {
    fake_os 24.04
    local out
    if out=$(bash "$ROOT/installer/install.sh" --dry-run 2>&1); then echo "should fail"; return 1; fi
    echo "$out" | grep -q "needs Ubuntu 26.04"
}

install_then_uninstall_round_trip() {
    fake_os 26.04; seed_session
    bash "$ROOT/installer/install.sh" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    local ext="$HOME/.local/share/gnome-shell/extensions/glassdesk@kirunithrayan.github.io"
    [ -f "$ext/metadata.json" ] && [ -f "$ext/schemas/gschemas.compiled" ] || { echo "extension not installed"; return 1; }
    [ -f "$HOME/.themes/Glassdesk-Dark/gnome-shell/gnome-shell.css" ] || { echo "theme missing"; return 1; }
    [ -f "$HOME/.themes/Glassdesk-Dark/gnome-shell/overview-blur.jpg" ] || { echo "overview image missing"; tail "$HOME/install.log"; return 1; }
    [ -f "$GD_DATA/backups/original/dconf.ini" ] || { echo "no dconf backup"; return 1; }
    gs org.gnome.shell enabled-extensions | grep -q "glassdesk@kirunithrayan.github.io"
    if gs org.gnome.shell enabled-extensions | grep -q transparent-top-bar; then echo "top bar extension still on"; return 1; fi
    eq "$(gs org.gnome.shell.extensions.user-theme name)" "'Glassdesk-Dark'"
    gs org.gnome.shell.extensions.glassdesk widgets | grep -q '"widget": *"metrics"'
    gsettings set org.gnome.desktop.interface accent-color "'teal'"     # a change of the user's own
    bash "$ROOT/installer/uninstall.sh" > "$HOME/uninstall.log" 2>&1
    [ ! -e "$ext" ] && [ ! -e "$HOME/.themes/Glassdesk-Dark" ] || { echo "files left behind"; return 1; }
    grep -v "accent-color" "$FAKE_GSETTINGS_DB" | sort > "$HOME/after"
    sort "$HOME/db.before" > "$HOME/before"
    # keys Glassdesk set that did not exist before come back as their old value '' — compare the rest
    diff <(grep -v " ''$" "$HOME/before") <(grep -v " ''$" "$HOME/after") || { echo "settings not restored"; return 1; }
    eq "$(gs org.gnome.desktop.interface accent-color)" "'teal'"
}

install_continues_when_extension_download_is_cancelled() {
    fake_os 26.04; seed_session
    export FAKE_INSTALL_RESULT=cancelled
    bash "$ROOT/installer/install.sh" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q "blur-my-shell@aunetx was not installed" "$HOME/install.log"
    [ -f "$HOME/.themes/Glassdesk-Dark/gnome-shell/gnome-shell.css" ]
}

widgets_from_profile_do_not_replace_the_users_list() {
    fake_os 26.04; seed_session
    gsettings set org.gnome.shell.extensions.glassdesk widgets "'[{\"id\":\"mine\",\"widget\":\"command\"}]'"
    bash "$ROOT/installer/install.sh" > "$HOME/install.log" 2>&1
    gs org.gnome.shell.extensions.glassdesk widgets | grep -q '"mine"'
}

uninstall_rejects_unknown_arguments() {
    fake_os 26.04; seed_session
    bash "$ROOT/installer/install.sh" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    local ext="$HOME/.local/share/gnome-shell/extensions/glassdesk@kirunithrayan.github.io"
    if bash "$ROOT/installer/uninstall.sh" --dryrun > "$HOME/un.log" 2>&1; then echo "a mistyped option was accepted"; return 1; fi
    [ -e "$ext" ] || { echo "a mistyped option uninstalled for real"; return 1; }
    grep -q "unknown option" "$HOME/un.log"
}

devkit_uses_a_throwaway_home() {
    mkdir -p "$HOME/bin"
    printf '#!/bin/bash\necho "shell HOME=$HOME"\n' > "$HOME/bin/gnome-shell"; chmod +x "$HOME/bin/gnome-shell"
    local out
    out=$(PATH="$HOME/bin:$PATH" bash "$ROOT/tools/devkit.sh" 2>&1) || { echo "$out" | tail; return 1; }
    local seen; seen=$(echo "$out" | sed -n 's/^shell HOME=//p')
    [ -n "$seen" ] && [ "$seen" != "$HOME" ] || { echo "nested shell used the real HOME [$seen]"; return 1; }
}

default_profile_turns_desktop_icons_off() {
    fake_os 26.04; seed_session
    gsettings set org.gnome.shell disabled-extensions "@as []"      # Ubuntu's default: desktop icons on
    bash "$ROOT/installer/install.sh" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    gs org.gnome.shell disabled-extensions | grep -q "ding@rastersoft.com" || { echo "desktop icons left on: they catch clicks meant for the cards"; return 1; }
}

reinstall_keeps_widget_changes_made_after_install() {
    fake_os 26.04; seed_session
    bash "$ROOT/installer/install.sh" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    gsettings set org.gnome.shell.extensions.glassdesk widgets "'[{\"id\":\"mine\",\"widget\":\"command\"}]'"
    bash "$ROOT/installer/install.sh" > "$HOME/install2.log" 2>&1 || { tail "$HOME/install2.log"; return 1; }
    gs org.gnome.shell.extensions.glassdesk widgets | grep -q '"mine"' || { echo "your widget list was replaced"; return 1; }
}

dry_run_does_not_offer_to_replace_the_users_widget_list() {
    fake_os 26.04; seed_session
    gsettings set org.gnome.shell.extensions.glassdesk widgets "'[{\"id\":\"mine\",\"widget\":\"command\"}]'"
    local out
    out=$(bash "$ROOT/installer/install.sh" --dry-run 2>&1) || { echo "$out" | tail; return 1; }
    if echo "$out" | grep -q "glassdesk widgets"; then echo "dry run would replace the list"; return 1; fi
    echo "$out" | grep -q "keeping your own widget list"
}

corrupt_widgets_file_is_skipped_with_a_warning() {
    fake_os 26.04; seed_session
    mkdir -p "$HOME/prof"; echo '{broken' > "$HOME/prof/w.json"
    printf 'widgets.file=w.json\nbad line here\n' > "$HOME/prof/p.conf"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q "not valid JSON" "$HOME/install.log"
    grep -q "not KEY=value" "$HOME/install.log"
    eq "$(gs org.gnome.shell.extensions.glassdesk widgets)" "''"
}

profile_wallpaper_and_dock_keys_are_applied() {
    fake_os 26.04; seed_session
    mkdir -p "$HOME/prof"; cp "$HOME/wall.png" "$HOME/prof/w.png"
    printf 'desktop.wallpaper=w.png\ndock.position=BOTTOM\ndock.autohide=true\ndock.icon-size=40\ndesktop.icons=false\n' > "$HOME/prof/p.conf"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    gs org.gnome.desktop.background picture-uri | grep -q "file://$GD_DATA/wallpapers/w.png"
    eq "$(gs org.gnome.shell.extensions.dash-to-dock dock-position)" "'BOTTOM'"
    eq "$(gs org.gnome.shell.extensions.dash-to-dock dock-fixed)" false
    eq "$(gs org.gnome.shell.extensions.dash-to-dock dash-max-icon-size)" 40
    gs org.gnome.shell disabled-extensions | grep -q "ding@rastersoft.com"
}

profile_turns_power_mode_popup_off() {
    fake_os 26.04; seed_session
    mkdir -p "$HOME/prof"; printf 'popup.power-mode=false\n' > "$HOME/prof/p.conf"
    local before; before=$(gs org.gnome.shell.extensions.glassdesk power-mode-popup)
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q "unknown key" "$HOME/install.log" && { grep "unknown key" "$HOME/install.log"; return 1; }
    eq "$(gs org.gnome.shell.extensions.glassdesk power-mode-popup)" false
    bash "$ROOT/installer/uninstall.sh" > /dev/null 2>&1
    eq "$(gs org.gnome.shell.extensions.glassdesk power-mode-popup)" "$before"
}

# A home with your own GTK 3 CSS, GTK 4 linked to a theme (as theme installers do) and a Firefox snap profile.
seed_window_buttons_home() {
    mkdir -p "$HOME/.config/gtk-3.0" "$HOME/.config/gtk-4.0" "$HOME/.themes/T/gtk-4.0"
    printf '/* mine */\n' > "$HOME/.config/gtk-3.0/gtk.css"
    printf 'theme\n' > "$HOME/.themes/T/gtk-4.0/gtk.css"; printf 'theme-dark\n' > "$HOME/.themes/T/gtk-4.0/gtk-dark.css"
    ln -s "$HOME/.themes/T/gtk-4.0/gtk.css" "$HOME/.config/gtk-4.0/gtk.css"
    ln -s "$HOME/.themes/T/gtk-4.0/gtk-dark.css" "$HOME/.config/gtk-4.0/gtk-dark.css"
    local ff="$HOME/snap/firefox/common/.mozilla/firefox"
    mkdir -p "$ff/abc.default"
    printf '[Profile0]\nName=default\nIsRelative=1\nPath=abc.default\nDefault=1\n' > "$ff/profiles.ini"
    printf 'user_pref("mine", 1);\n' > "$ff/abc.default/user.js"
    mkdir -p "$HOME/prof"; printf 'desktop.window-buttons=claude\n' > "$HOME/prof/p.conf"
}

profile_window_buttons_claude_round_trip() {
    fake_os 26.04; seed_session; seed_window_buttons_home
    local g3="$HOME/.config/gtk-3.0" g4="$HOME/.config/gtk-4.0" ffp="$HOME/snap/firefox/common/.mozilla/firefox/abc.default"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q "unknown key" "$HOME/install.log" && { grep "unknown key" "$HOME/install.log"; return 1; }
    grep -q '/\* mine \*/' "$g3/gtk.css" || { echo "own GTK 3 CSS lost"; return 1; }
    eq "$(grep -c "@import url(\"file://$g3/glassdesk-buttons.css\")" "$g3/gtk.css")" 1
    grep -q "file://$g3/glassdesk-close.svg.css" "$g3/glassdesk-buttons.css" || { echo "symbols not pointed at this home"; return 1; }
    for n in minimize maximize restore close; do grep -q '<svg' "$g3/glassdesk-$n.svg.css" || { echo "no $n symbol"; return 1; }; done
    [ ! -L "$g4/gtk.css" ] || { echo "GTK 4 still a link"; return 1; }
    grep -q "file://$HOME/.themes/T/gtk-4.0/gtk.css" "$g4/gtk.css" || { echo "GTK 4 lost the theme"; return 1; }
    grep -q "file://$HOME/.themes/T/gtk-4.0/gtk-dark.css" "$g4/gtk-dark.css" || { echo "GTK 4 dark lost the theme"; return 1; }
    grep -q "glassdesk-buttons-gtk4.css" "$g4/gtk.css"; grep -q "file://$g3/glassdesk-close.svg.css" "$g4/glassdesk-buttons-gtk4.css"
    grep -q '.titlebar-close' "$ffp/chrome/userChrome.css" || { echo "no Firefox userChrome.css"; return 1; }
    grep -q 'user_pref("mine", 1);' "$ffp/user.js" && grep -q 'toolkit.legacyUserProfileCustomizations.stylesheets", true' "$ffp/user.js" || { echo "user.js wrong"; return 1; }
    bash "$ROOT/installer/uninstall.sh" > /dev/null 2>&1
    eq "$(cat "$g3/gtk.css")" "/* mine */"
    [ ! -e "$g3/glassdesk-buttons.css" ] && [ ! -e "$g3/glassdesk-close.svg.css" ] && [ ! -e "$g4/glassdesk-buttons-gtk4.css" ] || { echo "button files left behind"; return 1; }
    eq "$(readlink "$g4/gtk.css")" "$HOME/.themes/T/gtk-4.0/gtk.css"
    eq "$(readlink "$g4/gtk-dark.css")" "$HOME/.themes/T/gtk-4.0/gtk-dark.css"
    [ ! -e "$ffp/chrome/userChrome.css" ] || { echo "Firefox userChrome.css left behind"; return 1; }
    eq "$(cat "$ffp/user.js")" 'user_pref("mine", 1);'
}

window_buttons_keep_the_users_firefox_and_gtk3_files() {
    fake_os 26.04; seed_session; seed_window_buttons_home
    local g3="$HOME/.config/gtk-3.0" ffp="$HOME/snap/firefox/common/.mozilla/firefox/abc.default"
    mkdir -p "$ffp/chrome" "$HOME/dotfiles"
    printf '#tabbrowser-tabs { color: red; }\n' > "$ffp/chrome/userChrome.css"
    printf '/* from dotfiles */\n' > "$HOME/dotfiles/gtk.css"
    rm "$g3/gtk.css"; ln -s "$HOME/dotfiles/gtk.css" "$g3/gtk.css"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > /dev/null 2>&1
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q 'tabbrowser-tabs' "$ffp/chrome/userChrome.css" || { echo "reinstall dropped the user's userChrome.css rules"; return 1; }
    eq "$(grep -c 'Glassdesk: window buttons' "$ffp/chrome/userChrome.css")" 1
    grep -q "@import url(\"file://$HOME/dotfiles/gtk.css\")" "$g3/gtk.css" || { echo "symlinked gtk.css not imported from its target"; return 1; }
    eq "$(cat "$HOME/dotfiles/gtk.css")" "/* from dotfiles */"
    printf 'mine\n' > "$ffp/chrome/userContent.css"
    bash "$ROOT/installer/uninstall.sh" > /dev/null 2>&1
    eq "$(cat "$ffp/chrome/userChrome.css")" '#tabbrowser-tabs { color: red; }'
    [ -f "$ffp/chrome/userContent.css" ] || { echo "uninstall deleted the user's own chrome file"; return 1; }
    eq "$(readlink "$g3/gtk.css")" "$HOME/dotfiles/gtk.css"
}

window_buttons_reinstall_does_not_stack() {
    fake_os 26.04; seed_session; seed_window_buttons_home
    local g3="$HOME/.config/gtk-3.0" g4="$HOME/.config/gtk-4.0" ffp="$HOME/snap/firefox/common/.mozilla/firefox/abc.default"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > /dev/null 2>&1
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    eq "$(grep -c glassdesk-buttons.css "$g3/gtk.css")" 1
    eq "$(grep -c '@import' "$g4/gtk.css")" 2
    grep -q "file://$HOME/.themes/T/gtk-4.0/gtk.css" "$g4/gtk.css" || { echo "GTK 4 lost the theme on reinstall"; return 1; }
    eq "$(grep -c legacyUserProfileCustomizations "$ffp/user.js")" 1
    bash "$ROOT/installer/uninstall.sh" > /dev/null 2>&1
    eq "$(cat "$g3/gtk.css")" "/* mine */"
    eq "$(readlink "$g4/gtk.css")" "$HOME/.themes/T/gtk-4.0/gtk.css"
}

window_buttons_work_without_gtk_config_or_firefox() {
    fake_os 26.04; seed_session
    mkdir -p "$HOME/prof"; printf 'desktop.window-buttons=claude\n' > "$HOME/prof/p.conf"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q glassdesk-buttons.css "$HOME/.config/gtk-3.0/gtk.css"
    eq "$(grep -c '@import' "$HOME/.config/gtk-4.0/gtk.css")" 1
    [ ! -e "$HOME/snap" ] && [ ! -e "$HOME/.mozilla" ] || { echo "made a Firefox folder"; return 1; }
    bash "$ROOT/installer/uninstall.sh" > /dev/null 2>&1
    [ ! -e "$HOME/.config/gtk-3.0/gtk.css" ] && [ ! -e "$HOME/.config/gtk-4.0/gtk.css" ] || { echo "files left behind"; return 1; }
}

window_buttons_unknown_style_warns_and_changes_nothing() {
    fake_os 26.04; seed_session
    mkdir -p "$HOME/prof"; printf 'desktop.window-buttons=round\n' > "$HOME/prof/p.conf"
    bash "$ROOT/installer/install.sh" --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    grep -q "desktop.window-buttons 'round'" "$HOME/install.log" || { echo "no warning"; return 1; }
    [ ! -e "$HOME/.config/gtk-3.0" ] && [ ! -e "$HOME/.config/gtk-4.0" ] || { echo "changed GTK config"; return 1; }
}

window_buttons_dry_run_changes_nothing() {
    fake_os 26.04; seed_session; seed_window_buttons_home
    bash "$ROOT/installer/install.sh" --dry-run --profile "$HOME/prof/p.conf" > "$HOME/install.log" 2>&1 || { tail "$HOME/install.log"; return 1; }
    eq "$(cat "$HOME/.config/gtk-3.0/gtk.css")" "/* mine */"
    [ -L "$HOME/.config/gtk-4.0/gtk.css" ] && [ ! -e "$HOME/snap/firefox/common/.mozilla/firefox/abc.default/chrome" ] || { echo "dry run changed files"; return 1; }
}

for fn in $(declare -F | awk '{print $3}' | grep -vE '^(t|eq|gs|fake_os|seed_session|seed_window_buttons_home)$'); do
    t "$fn"
done
echo
echo "installer: $passed passed, $failed failed"
[ "$failed" = 0 ]
