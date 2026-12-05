// Small async file helpers (never block the shell's main loop).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// Resolves with the file's text, or null when it cannot be read.
export function loadText(path, cancellable = null) {
    return new Promise(resolve => {
        Gio.File.new_for_path(path).load_contents_async(cancellable, (f, res) => {
            try {
                const [, bytes] = f.load_contents_finish(res);
                resolve(new TextDecoder().decode(bytes));
            } catch {
                resolve(null);
            }
        });
    });
}

// Resolves with the names of a directory's entries (sorted), or [] when it cannot be listed.
export function listDir(path, cancellable = null) {
    return new Promise(resolve => {
        const dir = Gio.File.new_for_path(path);
        dir.enumerate_children_async('standard::name', Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT,
            cancellable, (d, res) => {
                let iter;
                try {
                    iter = d.enumerate_children_finish(res);
                } catch {
                    resolve([]);
                    return;
                }
                const names = [];
                const next = () => iter.next_files_async(64, GLib.PRIORITY_DEFAULT, cancellable, (it, r) => {
                    let infos;
                    try {
                        infos = it.next_files_finish(r);
                    } catch {
                        infos = [];
                    }
                    if (!infos.length) {
                        iter.close_async(GLib.PRIORITY_DEFAULT, null, null);
                        resolve(names.sort());
                        return;
                    }
                    names.push(...infos.map(i => i.get_name()));
                    next();
                });
                next();
            });
    });
}

// Writes bytes (Uint8Array or string) to path atomically. Resolves true on success.
export function writeFile(path, data, cancellable = null) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    return new Promise(resolve => {
        Gio.File.new_for_path(path).replace_contents_bytes_async(new GLib.Bytes(bytes), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable, (f, res) => {
                try {
                    f.replace_contents_finish(res);
                    resolve(true);
                } catch {
                    resolve(false);
                }
            });
    });
}
