import GLib from 'gi://GLib';
import {assertEqual, assertDeepEqual, assertTrue} from './assert.js';
import {
    findBattery, readBattery, findTempSensor, readTempC, findWifi, readProc, readDisk,
    findGpuIdleCounter, readCounter,
} from '../../extension/lib/metrics-sources.js';

const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const root = `${here}/fixtures/sysroot`;
const empty = `${here}/fixtures/emptyroot`;

export const tests = {
    'finds the battery': async () => assertEqual(await findBattery(root), 'BAT0'),
    'no battery on a desktop': async () => assertEqual(await findBattery(empty), null),
    'reads battery percent and status': async () =>
        assertDeepEqual(await readBattery(root, 'BAT0'), {percent: 84, status: 'Charging'}),
    'unreadable battery is null': async () => assertEqual(await readBattery(root, 'AC'), null),
    'prefers coretemp sensor': async () =>
        assertEqual(await findTempSensor(root), `${root}/sys/class/hwmon/hwmon3`),
    'no known sensor is null': async () => assertEqual(await findTempSensor(empty), null),
    'reads temperature in °C': async () => assertEqual(await readTempC(`${root}/sys/class/hwmon/hwmon3`), 53),
    'missing temperature is null': async () => assertEqual(await readTempC(`${root}/sys/class/hwmon/hwmon5`), null),
    'finds the GPU idle counter, skipping cards without one': async () =>
        assertEqual(await findGpuIdleCounter(root), `${root}/sys/class/drm/card1/gt/gt0/rc6_residency_ms`),
    'finds the older GPU idle counter location': async () =>
        assertEqual(await findGpuIdleCounter(`${here}/fixtures/gpu-legacy`),
            `${here}/fixtures/gpu-legacy/sys/class/drm/card0/power/rc6_residency_ms`),
    'no supported GPU is null': async () => assertEqual(await findGpuIdleCounter(empty), null),
    'reads a counter': async () =>
        assertEqual(await readCounter(`${root}/sys/class/drm/card1/gt/gt0/rc6_residency_ms`), 123456),
    'missing counter is null': async () => assertEqual(await readCounter(`${root}/sys/class/drm/card0/dev2`), null),
    'finds the wireless interface': async () => assertEqual(await findWifi(root), 'wlan0'),
    'no wifi is null': async () => assertEqual(await findWifi(empty), null),
    'reads proc files under the root': async () => assertTrue((await readProc(root, 'meminfo')).startsWith('MemTotal')),
    'missing proc file is null': async () => assertEqual(await readProc(empty, 'stat'), null),
    'disk usage of a real path': async () => {
        const d = await readDisk(here);
        assertTrue(d && d.totalBytes > 0 && d.usedBytes > 0 && d.usedBytes <= d.totalBytes, JSON.stringify(d));
    },
    'disk usage of a missing path is null': async () => assertEqual(await readDisk(`${here}/nope`), null),
};
