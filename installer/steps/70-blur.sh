# Blur My Shell: which parts are blurred. Only keys the profile sets are touched.
# shellcheck shell=bash
step_run() {
    local dir base=org.gnome.shell.extensions.blur-my-shell key component value
    dir=$(ext_schemadir blur-my-shell@aunetx)
    if [ "$dir" = - ] && ! is_dry_run && ! gsettings list-keys "$base" >/dev/null 2>&1; then
        warn "Blur My Shell is not installed; skipping blur settings"
        return 0
    fi
    for pair in overview:overview dock:dash-to-dock panel:panel popups:popup appfolders:appfolder lockscreen:lockscreen \
            window-list:window-list coverflow:coverflow-alt-tab screenshot:screenshot; do
        key=${pair%%:*} component=${pair#*:}
        profile_has "blur.$key" || continue
        value=$(profile_get "blur.$key")
        state_set "$base.$component" blur "$value" "$dir"
    done
    profile_has blur.power-saver-pause && state_set "$base" power-saver "$(profile_get blur.power-saver-pause)" "$dir"
    return 0
}
