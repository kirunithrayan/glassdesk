// Parsers and formatters for the metrics widget. Pure functions over /proc and /sys text.

// First "cpu " line of /proc/stat. idle = idle + iowait; total = user..steal (guest is already in user).
export function parseStat(text) {
    const line = (text || '').split('\n').find(l => l.startsWith('cpu '));
    if (!line)
        return {idle: 0, total: 0};
    const f = line.trim().split(/\s+/).slice(1, 9).map(Number).map(n => (Number.isFinite(n) ? n : 0));
    return {idle: (f[3] ?? 0) + (f[4] ?? 0), total: f.reduce((a, b) => a + b, 0)};
}

export function cpuPercent(prev, cur) {
    const total = cur.total - prev.total;
    if (total <= 0)
        return 0;
    const busy = total - (cur.idle - prev.idle);
    return Math.min(100, Math.max(0, Math.round((busy / total) * 100)));
}

export function parseMeminfo(text) {
    const kb = key => Number((text || '').match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'))?.[1] ?? 0);
    const totalKb = kb('MemTotal');
    return {usedKb: Math.max(0, totalKb - kb('MemAvailable')), totalKb};
}

// /proc/net/dev: "iface: rx_bytes ... (8 fields) tx_bytes ...". Returns null when iface is absent.
export function parseNetDev(text, iface) {
    for (const line of (text || '').split('\n')) {
        const colon = line.indexOf(':');
        if (colon < 0 || line.slice(0, colon).trim() !== iface)
            continue;
        const f = line.slice(colon + 1).trim().split(/\s+/).map(Number);
        if (f.length < 9 || !Number.isFinite(f[0]) || !Number.isFinite(f[8]))
            return null;
        return {rx: f[0], tx: f[8]};
    }
    return null;
}

export function rate(prevBytes, curBytes, seconds) {
    if (!(seconds > 0) || curBytes < prevBytes)
        return 0;
    return (curBytes - prevBytes) / seconds;
}

const UNITS = ['KiB', 'MiB', 'GiB', 'TiB'];

export function formatBytes(n) {
    if (!(n >= 1024))
        return `${Math.max(0, Math.round(n || 0))} B`;
    let v = n;
    let i = -1;
    while (v >= 1024 && i < UNITS.length - 1) {
        v /= 1024;
        i++;
    }
    return `${v.toFixed(1)} ${UNITS[i]}`;
}

export function formatRate(n) {
    return `${formatBytes(n)}/s`;
}

export function pickBattery(names) {
    return names.find(n => n.startsWith('BAT')) ?? null;
}

export function pickWifi(ifaces) {
    return ifaces.find(i => i.wireless)?.name ?? null;
}

const SENSOR_PREFERENCE = ['coretemp', 'k10temp', 'acpitz'];

export function pickTempSensor(hwmons) {
    for (const want of SENSOR_PREFERENCE) {
        const hit = hwmons.find(h => h.name === want);
        if (hit)
            return hit.path;
    }
    return null;
}

// Share of time the GPU was awake between two samples of its idle-state (RC6) counter:
// {idleMs, timeMs} each. Returns a whole percent, or null when the samples can't be compared.
export function gpuBusyPercent(prev, cur) {
    const wall = cur.timeMs - prev.timeMs;
    const idle = cur.idleMs - prev.idleMs;
    if (!(wall > 0) || !(idle >= 0))
        return null;
    return Math.round(100 * Math.max(0, Math.min(1, 1 - idle / wall)));
}
