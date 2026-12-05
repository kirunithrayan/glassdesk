// Opens the real preferences window for Glassdesk inside the headless shell and checks that it shows up.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {UUID, extension, runChecks, screenshot, waitFor} from './harness.js';

export const METRICS = {};

export async function run() {
    await runChecks(async r => {
        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        // Apps started over D-Bus need the display; the session bus has not been told about it yet.
        const env = ['WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'].map(k => [k, GLib.getenv(k) ?? '']);
        await Gio.DBus.session.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'UpdateActivationEnvironment', new GLib.Variant('(a{ss})', [Object.fromEntries(env)]),
            null, Gio.DBusCallFlags.NONE, -1, null);
        Gio.Subprocess.new(['gnome-extensions', 'prefs', UUID], Gio.SubprocessFlags.NONE);
        const win = await waitFor(() => global.get_window_actors().map(a => a.meta_window)
            .find(w => /Glassdesk/.test(w.get_title() ?? '')), 20000, 250);
        r.check('preferences window opens', !!win,
            JSON.stringify(global.get_window_actors().map(a => a.meta_window.get_title())));
        await new Promise(res => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => res()));
        await screenshot('prefs');
        win?.delete(global.get_current_time());
    });
}
