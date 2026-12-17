// Async readers for the metrics widget. Every reader takes `root` (normally '/') so tests can point it
// at a fake /sys and /proc tree. Anything missing resolves to null; nothing throws.
import Gio from 'gi://Gio';

import {listDir, loadText} from './files.js';
import {pickBattery, pickTempSensor, pickWifi} from './metrics-parse.js';

const join = (...parts) => parts.join('/').replace(/\/+/g, '/');

export async function findBattery(root = '/') {
    return pickBattery(await listDir(join(root, 'sys/class/power_supply')));
}

export async function readBattery(root, name) {
    const dir = join(root, 'sys/class/power_supply', name);
    const [capacity, status] = await Promise.all([loadText(`${dir}/capacity`), loadText(`${dir}/status`)]);
    const percent = Number.parseInt(capacity, 10);
    if (!Number.isFinite(percent))
        return null;
    return {percent: Math.max(0, Math.min(100, percent)), status: (status ?? '').trim()};
}

export async function findTempSensor(root = '/') {
    const base = join(root, 'sys/class/hwmon');
    const hwmons = await Promise.all((await listDir(base)).map(async n => ({
        path: `${base}/${n}`,
        name: ((await loadText(`${base}/${n}/name`)) ?? '').trim(),
    })));
    return pickTempSensor(hwmons);
}

// First temperature input of a hwmon device, in whole °C.
export async function readTempC(hwmonPath) {
    const milli = Number.parseInt(await loadText(`${hwmonPath}/temp1_input`), 10);
    return Number.isFinite(milli) ? Math.round(milli / 1000) : null;
}

// Idle-state (RC6) counter file of the first Intel GPU that has one, or null. Newer kernels keep it
// per graphics tile (gt/gt0), older ones under power/.
export async function findGpuIdleCounter(root = '/') {
    const base = join(root, 'sys/class/drm');
    const cards = (await listDir(base)).filter(n => /^card\d+$/.test(n)).sort();
    for (const card of cards) {
        for (const rel of ['gt/gt0/rc6_residency_ms', 'power/rc6_residency_ms']) {
            const path = `${base}/${card}/${rel}`;
            if (Number.isFinite(Number.parseInt(await loadText(path), 10)))
                return path;
        }
    }
    return null;
}

// Whole-number counter in a sysfs file, or null.
export async function readCounter(path) {
    const n = Number.parseInt(await loadText(path), 10);
    return Number.isFinite(n) ? n : null;
}

export async function findWifi(root = '/') {
    const base = join(root, 'sys/class/net');
    const ifaces = await Promise.all((await listDir(base)).map(async name => ({
        name,
        wireless: (await listDir(`${base}/${name}`)).includes('wireless'),
    })));
    return pickWifi(ifaces);
}

// Text of /proc/<name> under root, or null.
export function readProc(root, name) {
    return loadText(join(root, 'proc', name));
}

// {usedBytes, totalBytes} of the filesystem holding path, or null.
export function readDisk(path) {
    return new Promise(resolve => {
        Gio.File.new_for_path(path).query_filesystem_info_async('filesystem::size,filesystem::used,filesystem::free',
            0, null, (f, res) => {
                try {
                    const info = f.query_filesystem_info_finish(res);
                    const totalBytes = info.get_attribute_uint64('filesystem::size');
                    let usedBytes = info.get_attribute_uint64('filesystem::used');
                    if (!info.has_attribute('filesystem::used'))
                        usedBytes = totalBytes - info.get_attribute_uint64('filesystem::free');
                    resolve(totalBytes > 0 ? {usedBytes, totalBytes} : null);
                } catch {
                    resolve(null);
                }
            });
    });
}
