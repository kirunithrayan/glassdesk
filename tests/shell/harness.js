// Helpers for in-shell checks (loaded by GNOME Shell's --automation-script).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export const UUID = 'glassdesk@kirunithrayan.github.io';

export function sleep(ms) {
    return new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        r();
        return GLib.SOURCE_REMOVE;
    }));
}

export async function waitFor(fn, timeoutMs = 10000, stepMs = 100) {
    const end = Date.now() + timeoutMs;
    for (;;) {
        const v = fn();
        if (v)
            return v;
        if (Date.now() > end)
            return null;
        await sleep(stepMs);
    }
}

export async function extension() {
    return waitFor(() => {
        const e = Main.extensionManager.lookup(UUID);
        return e?.state === 1 /* ACTIVE */ ? e : null;
    });
}

export function cards() {
    return Main.layoutManager._backgroundGroup.get_children().filter(a => a.has_style_class_name?.('gd-card'));
}

export function texts(actor) {
    const out = [];
    const walk = a => {
        if (!a.visible)
            return;
        if (a instanceof St.Label)
            out.push(a.text);
        for (const c of a.get_children())
            walk(c);
    };
    walk(actor);
    return out;
}

// Measures the longest gap between 10 ms timer ticks over `ms`: a blocked main loop shows up as a big gap.
export async function worstStall(ms) {
    let last = GLib.get_monotonic_time();
    let worst = 0;
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
        const now = GLib.get_monotonic_time();
        worst = Math.max(worst, (now - last) / 1000);
        last = now;
        return GLib.SOURCE_CONTINUE;
    });
    await sleep(ms);
    GLib.source_remove(id);
    return worst;
}

export async function screenshot(name) {
    const dir = GLib.getenv('GD_TEST_SHOTS');
    const file = Gio.File.new_for_path(`${dir}/${name}.png`);
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shooter = new Shell.Screenshot();
    await new Promise((resolve, reject) => shooter.screenshot(false, stream, (s, res) => {
        try {
            s.screenshot_finish(res);
            resolve();
        } catch (e) {
            reject(e);
        }
    }));
    stream.close(null);
    return file.get_path();
}

// Collects named checks and writes the result file the runner reads.
export class Results {
    constructor() {
        this.passed = [];
        this.failures = [];
        this.extra = {};
    }

    check(name, cond, detail = '') {
        if (cond)
            this.passed.push(name);
        else
            this.failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
    }

    write() {
        const out = GLib.getenv('GD_TEST_OUT');
        const body = JSON.stringify({ok: this.failures.length === 0, passed: this.passed, failures: this.failures, ...this.extra}, null, 1);
        GLib.file_set_contents(out, body);
    }
}

// Wraps a check body so a thrown error is reported instead of hanging the run.
export async function runChecks(body) {
    const r = new Results();
    // The test shell must not reach the real session's sockets (keyring, Wayland, pipewire...).
    const runtime = GLib.getenv('XDG_RUNTIME_DIR') ?? '';
    r.check('runs with a private runtime dir', runtime && !runtime.startsWith('/run/user/'), runtime);
    try {
        await body(r);
    } catch (e) {
        r.failures.push(`check script threw: ${e.message}\n${e.stack}`);
    }
    r.write();
}
