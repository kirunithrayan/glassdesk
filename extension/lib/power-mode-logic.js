// Performance-mode names, icons and PPD sync rules. Pure logic, no GNOME imports.

const LABELS = {
    'low-power': 'Power Saver',
    'quiet': 'Quiet',
    'balanced': 'Balanced',
    'performance': 'Performance',
};
const SAVER = ['low-power', 'quiet', 'cool'];
const PERF = ['performance', 'balanced-performance', 'max-power'];
const PPD = {'low-power': 'power-saver', 'balanced': 'balanced', 'performance': 'performance'};

export function modeLabel(name) {
    if (!name)
        return 'Unknown';
    if (LABELS[name])
        return LABELS[name];
    return name.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

export function modeIcon(name) {
    if (SAVER.includes(name))
        return 'power-profile-power-saver-symbolic';
    if (PERF.includes(name))
        return 'power-profile-performance-symbolic';
    return 'power-profile-balanced-symbolic';
}

export function ppdProfileFor(name) {
    return PPD[name] ?? null;
}

export function ppdProfileToSet(firmware, ppdActive) {
    const want = ppdProfileFor(firmware);
    if (!want || !ppdActive || want === ppdActive)
        return null;
    return want;
}
