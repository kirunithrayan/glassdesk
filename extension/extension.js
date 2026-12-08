// Glassdesk: glass widget cards on the GNOME desktop.
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Host} from './lib/host.js';
import {PowerModeWatcher} from './lib/power-mode.js';
import {WallpaperWatcher} from './lib/wallpaper.js';

export default class GlassdeskExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._host = new Host(this, this._settings);
        this._host.enable();
        this._wallpaper = new WallpaperWatcher(this, this._settings);
        this._wallpaper.start();
        this._powerMode = new PowerModeWatcher();
        this._powerModeId = this._settings.connect('changed::power-mode-popup', () => this._syncPowerMode());
        this._syncPowerMode();
    }

    _syncPowerMode() {
        if (this._settings.get_boolean('power-mode-popup'))
            this._powerMode.start();
        else
            this._powerMode.stop();
    }

    disable() {
        if (this._powerModeId)
            this._settings.disconnect(this._powerModeId);
        this._powerModeId = 0;
        this._powerMode?.stop();
        this._powerMode = null;
        this._wallpaper?.stop();
        this._wallpaper = null;
        this._host?.disable();
        this._host = null;
        this._settings = null;
    }
}
