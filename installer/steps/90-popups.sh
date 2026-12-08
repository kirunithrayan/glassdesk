# Turns the performance-mode pop-up on or off, as the profile says.
# shellcheck shell=bash
step_run() {
    profile_has popup.power-mode || return 0
    local value
    value=$(profile_get popup.power-mode)
    case $value in
        true | false) state_set org.gnome.shell.extensions.glassdesk power-mode-popup "$value" "$GD_EXT_DIR/$GD_UUID/schemas" ;;
        *) warn "popup.power-mode '$value' is not true or false; left unchanged" ;;
    esac
}
