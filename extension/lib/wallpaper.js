// Keeps the overview background in step with the wallpaper: when the wallpaper (or light/dark style)
// changes, blurs it once into ~/.themes/Glassdesk-Dark/gnome-shell/overview-blur.jpg and reloads the
// shell theme so the overview shows it. Only when `follow-wallpaper` is on and the theme is installed.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {runCommand} from './proc.js';

const DEBOUNCE_MS = 1000;
const TIMEOUT_S = 60;

export class WallpaperWatcher {
    constructor(extension, settings) {
        this._extension = extension;
        this._settings = settings;
        this._ids = [];
        this._timer = 0;
        this._running = false;
        this._again = false;
        this._cancellable = new Gio.Cancellable();
    }

    get _themeDir() {
        return GLib.build_filenamev([GLib.get_home_dir(), '.themes', 'Glassdesk-Dark', 'gnome-shell']);
    }

    start() {
        this._background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const queue = () => this._queue();
        this._ids = [
            [this._background, this._background.connect('changed::picture-uri', queue)],
            [this._background, this._background.connect('changed::picture-uri-dark', queue)],
            [this._interface, this._interface.connect('changed::color-scheme', queue)],
            [this._settings, this._settings.connect('changed::follow-wallpaper', queue)],
        ];
    }

    stop() {
        for (const [obj, id] of this._ids)
            obj.disconnect(id);
        this._ids = [];
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._stopped = true;
        this._cancellable.cancel(); // stops a blur that is still running
        this._background = null;
        this._interface = null;
    }

    _queue() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DEBOUNCE_MS, () => {
            this._timer = 0;
            this._regenerate().catch(e => logError(e, 'glassdesk: wallpaper blur failed'));
            return GLib.SOURCE_REMOVE;
        });
    }

    _wallpaperPath() {
        const dark = this._interface.get_string('color-scheme') === 'prefer-dark';
        const uri = this._background.get_string(dark ? 'picture-uri-dark' : 'picture-uri') ||
            this._background.get_string('picture-uri');
        if (!uri.startsWith('file://'))
            return null;
        try {
            return GLib.filename_from_uri(uri)[0];
        } catch {
            return null;
        }
    }

    async _regenerate() {
        if (this._running) {
            this._again = true; // one more pass when the current one ends
            return;
        }
        if (!this._settings.get_boolean('follow-wallpaper') || this._stopped)
            return;
        const dir = this._themeDir;
        const src = this._wallpaperPath();
        if (!src || !GLib.file_test(dir, GLib.FileTest.IS_DIR))
            return;
        this._running = true;
        try {
            const script = GLib.build_filenamev([this._extension.path, 'tools', 'blur-wallpaper.py']);
            const out = GLib.build_filenamev([dir, 'overview-blur.jpg']);
            const r = await runCommand(['python3', script, src, out], TIMEOUT_S, this._cancellable);
            if (this._stopped)
                return;
            if (!r.ok) {
                console.warn(`glassdesk: could not blur ${src}: ${r.error}`);
                return;
            }
            // Restyling makes the overview load the new picture.
            Main.loadTheme();
        } finally {
            this._running = false;
            if (this._again && !this._stopped) {
                this._again = false;
                this._queue();
            }
        }
    }
}
