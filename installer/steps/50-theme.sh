# Installs the Glassdesk-Dark shell theme and selects the profile's shell theme in User Themes.
# shellcheck shell=bash
step_run() {
    state_put_file "$GD_ROOT/theme/Glassdesk-Dark" "$HOME/.themes/Glassdesk-Dark"
    local theme
    theme=$(profile_get theme.shell Glassdesk-Dark)
    state_set org.gnome.shell.extensions.user-theme name "'$theme'" \
        "$(ext_schemadir user-theme@gnome-shell-extensions.gcampax.github.com)"
}
