// Glassdesk: glass widget cards on the GNOME desktop.
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Host} from './lib/host.js';
import {WallpaperWatcher} from './lib/wallpaper.js';

export default class GlassdeskExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._host = new Host(this, this._settings);
        this._host.enable();
        this._wallpaper = new WallpaperWatcher(this, this._settings);
        this._wallpaper.start();
    }

    disable() {
        this._wallpaper?.stop();
        this._wallpaper = null;
        this._host?.disable();
        this._host = null;
        this._settings = null;
    }
}
