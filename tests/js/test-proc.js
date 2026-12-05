import {assertEqual, assertTrue} from './assert.js';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {runCommand} from '../../extension/lib/proc.js';

// True while a process whose command line contains `marker` is alive.
function alive(marker) {
    const [, out] = GLib.spawn_sync(null, ['pgrep', '-f', '--', marker], null, GLib.SpawnFlags.SEARCH_PATH, null);
    return new TextDecoder().decode(out).trim() !== '';
}
const wait = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));

export const tests = {
    'runs a command and returns stdout': async () => {
        const r = await runCommand(['sh', '-c', 'echo hi'], 5);
        assertTrue(r.ok, JSON.stringify(r));
        assertEqual(r.stdout, 'hi\n');
        assertEqual(r.error, null);
    },
    'hanging command times out': async () => {
        const t0 = Date.now();
        const r = await runCommand(['sleep', '30'], 1);
        assertEqual(r.ok, false);
        assertEqual(r.error, 'timed out');
        assertTrue(Date.now() - t0 < 3000, 'took too long');
    },
    'failing command reports exit status': async () => {
        const r = await runCommand(['sh', '-c', 'echo out; echo bad >&2; exit 3'], 5);
        assertEqual(r.ok, false);
        assertEqual(r.stdout, 'out\n');
        assertTrue(r.error.includes('bad'), r.error);
    },
    'flooding command is cut and stopped': async () => {
        const t0 = Date.now();
        const r = await runCommand(['yes'], 10);
        assertTrue(r.ok, JSON.stringify(r.error));
        assertTrue(r.stdout.length <= 65536 && r.stdout.length > 1000, `length ${r.stdout.length}`);
        assertTrue(Date.now() - t0 < 2000, 'took too long');
    },
    'background child holding the pipe does not hang past the timeout': async () => {
        const t0 = Date.now();
        const r = await runCommand(['sh', '-c', 'sleep 5 & echo started'], 1);
        assertTrue(Date.now() - t0 < 2500, 'took too long');
        assertEqual(r.error, 'timed out');
    },
    'timed-out pipeline leaves no child running': async () => {
        const r = await runCommand(['sh', '-c', 'sleep 23.4561 | cat'], 1);
        assertEqual(r.error, 'timed out');
        await wait(300);
        assertTrue(!alive('sleep 23.4561'), 'sleep from the pipeline is still running');
    },
    'flooding pipeline leaves no child running': async () => {
        const r = await runCommand(['sh', '-c', 'yes 23.4562 | cat'], 10);
        assertTrue(r.ok);
        await wait(300);
        assertTrue(!alive('yes 23.4562'), 'yes from the pipeline is still running');
    },
    'cancelling stops the command and its children': async () => {
        const c = new Gio.Cancellable();
        const p = runCommand(['sh', '-c', 'sleep 23.4563 | cat'], 30, c);
        await wait(300);
        c.cancel();
        const r = await p;
        assertEqual(r.error, 'cancelled');
        await wait(300);
        assertTrue(!alive('sleep 23.4563'), 'still running after cancel');
    },
    'missing program reports an error': async () => {
        const r = await runCommand(['/nonexistent/prog'], 5);
        assertEqual(r.ok, false);
        assertTrue(!!r.error);
    },
};
