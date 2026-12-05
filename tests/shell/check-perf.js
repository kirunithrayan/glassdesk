// Runs tools/overview-stall-probe.py against this headless shell: it must drive the overview and report.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {extension, runChecks} from './harness.js';

export const METRICS = {};

export async function run() {
    await runChecks(async r => {
        r.check('extension is active', !!await extension());
        let opened = 0;
        const id = Main.overview.connect('showing', () => opened++);
        const proc = Gio.Subprocess.new(['python3', `${GLib.getenv('GD_REPO')}/tools/overview-stall-probe.py`, '--rounds', '2'],
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        const [stdout, stderr] = await new Promise((res, rej) => proc.communicate_utf8_async(null, null, (p, result) => {
            try {
                const [, out, err] = p.communicate_utf8_finish(result);
                res([out, err]);
            } catch (e) {
                rej(e);
            }
        }));
        Main.overview.disconnect(id);
        r.check('probe exits 0', proc.get_exit_status() === 0, stderr);
        let data = null;
        try {
            data = JSON.parse(stdout);
        } catch {}
        r.check('probe prints medians', data && typeof data.open_median_ms === 'number' && data.close.length === 2, stdout);
        r.check('probe opened the overview twice', opened === 2, `${opened}`);
        r.extra.probe = data;
    });
}
