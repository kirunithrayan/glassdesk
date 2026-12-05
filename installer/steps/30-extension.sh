# Installs the Glassdesk extension for this user and turns it on (it loads at the next login).
# shellcheck shell=bash
step_run() {
    local dest="$GD_EXT_DIR/$GD_UUID"
    state_put_file "$GD_ROOT/extension" "$dest"
    run glib-compile-schemas "$dest/schemas"
    state_list_remove org.gnome.shell disabled-extensions "$GD_UUID"
    state_list_add org.gnome.shell enabled-extensions "$GD_UUID"
}
