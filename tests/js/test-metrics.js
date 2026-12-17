import GLib from 'gi://GLib';
import {assertEqual, assertDeepEqual} from './assert.js';
import {
    parseStat, cpuPercent, parseMeminfo, parseNetDev, rate, formatBytes, formatRate,
    pickBattery, pickWifi, pickTempSensor, gpuBusyPercent,
} from '../../extension/lib/metrics-parse.js';

const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const read = name => new TextDecoder().decode(GLib.file_get_contents(`${here}/fixtures/${name}`)[1]);

export const tests = {
    'cpu percent from two snapshots': () =>
        assertEqual(cpuPercent(parseStat(read('stat-a.txt')), parseStat(read('stat-b.txt'))), 25),
    'cpu percent with no change is 0': () => {
        const s = parseStat(read('stat-a.txt'));
        assertEqual(cpuPercent(s, s), 0);
    },
    'cpu idle includes iowait': () => assertDeepEqual(parseStat(read('stat-a.txt')), {idle: 800, total: 1000}),
    'garbage stat gives zeros': () => assertDeepEqual(parseStat('nonsense'), {idle: 0, total: 0}),
    'memory used = total - available': () =>
        assertDeepEqual(parseMeminfo(read('meminfo.txt')), {usedKb: 6000000, totalKb: 16000000}),
    'net dev for iface': () => assertDeepEqual(parseNetDev(read('net-dev.txt'), 'wlo1'), {rx: 1000, tx: 2000}),
    'net dev with no space after colon': () =>
        assertDeepEqual(parseNetDev(read('net-dev.txt'), 'enp0s31f6'), {rx: 123456789012, tx: 7}),
    'missing iface is null': () => assertEqual(parseNetDev(read('net-dev.txt'), 'eth9'), null),
    'rate': () => assertEqual(rate(1000, 3000, 2), 1000),
    'counter reset rate is 0': () => assertEqual(rate(5000, 100, 1), 0),
    'zero seconds rate is 0': () => assertEqual(rate(0, 100, 0), 0),
    'formatBytes': () => {
        assertEqual(formatBytes(512), '512 B');
        assertEqual(formatBytes(1288490188), '1.2 GiB');
        assertEqual(formatBytes(1229), '1.2 KiB');
    },
    'formatRate': () => assertEqual(formatRate(2048), '2.0 KiB/s'),
    'battery picked': () => assertEqual(pickBattery(['AC', 'BAT1']), 'BAT1'),
    'no battery -> null': () => assertEqual(pickBattery(['AC', 'ucsi-source-psy']), null),
    'wifi picked': () => assertEqual(pickWifi([{name: 'lo', wireless: false}, {name: 'wlo1', wireless: true}]), 'wlo1'),
    'no wifi -> null': () => assertEqual(pickWifi([{name: 'lo', wireless: false}]), null),
    'sensor preference coretemp over acpitz': () =>
        assertEqual(pickTempSensor([{path: '/a', name: 'acpitz'}, {path: '/c', name: 'coretemp'}]), '/c'),
    'k10temp picked on AMD': () =>
        assertEqual(pickTempSensor([{path: '/a', name: 'acpitz'}, {path: '/k', name: 'k10temp'}]), '/k'),
    'gpu busy is the share of time not idle': () =>
        assertEqual(gpuBusyPercent({idleMs: 1000, timeMs: 0}, {idleMs: 2500, timeMs: 2000}), 25),
    'gpu fully idle is 0': () => assertEqual(gpuBusyPercent({idleMs: 0, timeMs: 0}, {idleMs: 2000, timeMs: 2000}), 0),
    'gpu idle beyond wall time clamps to 0': () =>
        assertEqual(gpuBusyPercent({idleMs: 0, timeMs: 0}, {idleMs: 2100, timeMs: 2000}), 0),
    'gpu never idle is 100': () => assertEqual(gpuBusyPercent({idleMs: 50, timeMs: 0}, {idleMs: 50, timeMs: 2000}), 100),
    'gpu counter reset -> null': () => assertEqual(gpuBusyPercent({idleMs: 900, timeMs: 0}, {idleMs: 10, timeMs: 2000}), null),
    'gpu no time passed -> null': () => assertEqual(gpuBusyPercent({idleMs: 0, timeMs: 5}, {idleMs: 0, timeMs: 5}), null),
    'no known sensor -> null': () => assertEqual(pickTempSensor([{path: '/x', name: 'nvme'}]), null),
};
