// Shows GNOME's pop-up (OSD) when the firmware performance mode (platform_profile) changes, e.g. from
// a hotkey, and keeps power-profiles-daemon's ActiveProfile in step so the Power Mode menu is right.
// Watches the sysfs file with a kernel change notification (no polling); does nothing without the file.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GLibUnix from 'gi://GLibUnix';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {modeIcon, modeLabel, ppdProfileToSet} from './power-mode-logic.js';

const PPD_NAME = 'org.freedesktop.UPower.PowerProfiles';
const PPD_PATH = '/org/freedesktop/UPower/PowerProfiles';
// PPD is told only after the firmware has been quiet this long, so fast hotkey presses can't make it
// write a stale mode back over a newer one.
const SYNC_DELAY_MS = 1200;

export class PowerModeWatcher {
    constructor(path = '/sys/firmware/acpi/platform_profile') {
        this._path = path;
        this._stream = null;
        this._source = 0;
        this._value = null;
        this._proxy = null;
        this._cancellable = null;
        this._watchId = 0;
        this._timer = 0;
        this._warned = new Set();
    }

    start() {
        if (this._stream)
            return;
        try {
            this._stream = Gio.File.new_for_path(this._path).read(null);
            this._value = this._read(); // reading once arms the sysfs notification
        } catch (e) {
            try {
                this._stream?.close(null);
            } catch {}
            this._stream = null;
            this._warnOnce('missing', `no performance mode to watch (${e.message})`);
            return;
        }
        this._source = GLibUnix.fd_add_full(GLib.PRIORITY_DEFAULT, this._stream.get_fd(),
            GLib.IOCondition.PRI | GLib.IOCondition.ERR, () => this._onReady());
        // PPD can start late or restart: follow its name and only sync while it is there.
        this._watchId = Gio.bus_watch_name(Gio.BusType.SYSTEM, PPD_NAME, Gio.BusNameWatcherFlags.NONE,
            () => this._connectPpd(), () => this._dropPpd());
    }

    _connectPpd() {
        this._dropPpd();
        const cancellable = this._cancellable = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null,
            PPD_NAME, PPD_PATH, PPD_NAME, cancellable, (o, res) => {
                try {
                    const proxy = Gio.DBusProxy.new_for_bus_finish(res);
                    if (cancellable.is_cancelled())
                        return;
                    this._proxy = proxy;
                    // A press while PPD was away (lock screen, PPD starting late) left the menu behind.
                    this._armSync();
                } catch (e) {
                    if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        this._warnOnce('ppd', `power-profiles-daemon unavailable (${e.message})`);
                }
            });
    }

    _dropPpd() {
        this._cancellable?.cancel();
        this._cancellable = null;
        this._proxy = null;
    }

    stop() {
        if (this._source)
            GLib.source_remove(this._source);
        this._source = 0;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        if (this._watchId)
            Gio.bus_unwatch_name(this._watchId);
        this._watchId = 0;
        this._dropPpd();
        try {
            this._stream?.close(null);
        } catch {}
        this._stream = null;
        this._value = null;
    }

    // The fd watch callback. A failed read stops watching: PRI/ERR would stay raised and spin the main loop.
    _onReady() {
        let value;
        try {
            value = this._read();
        } catch (e) {
            this._warnOnce('stopped', `could not read ${this._path}, no longer watching it (${e.message})`);
            this._source = 0;
            return GLib.SOURCE_REMOVE;
        }
        this._changed(value);
        return GLib.SOURCE_CONTINUE;
    }

    _read() {
        this._stream.seek(0, GLib.SeekType.SET, null);
        return new TextDecoder().decode(this._stream.read_bytes(64, null).toArray()).trim();
    }

    // The single entry for a newly read value. Wakes are only hints (PPD's own write wakes us too, and
    // events can coalesce), so a value equal to the last one does nothing: that is what stops a loop.
    _changed(value) {
        if (!value || value === this._value)
            return;
        this._value = value;
        this._show(value);
        this._armSync();
    }

    _show(value) {
        Main.osdWindowManager.showAll(new Gio.ThemedIcon({name: modeIcon(value)}), modeLabel(value), null, null);
    }

    // Tells PPD once the firmware has been quiet for SYNC_DELAY_MS, using the mode read at that moment.
    _armSync() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SYNC_DELAY_MS, () => {
            this._timer = 0;
            let fresh = this._value;
            try {
                if (this._stream)
                    fresh = this._read(); // the firmware's mode now, not the one that started the wait
            } catch (e) {
                this._warnOnce('read', `could not read ${this._path} (${e.message})`);
            }
            if (fresh && fresh !== this._value) {
                // Its event will be deduped, so this is the only chance to show it.
                this._value = fresh;
                this._show(fresh);
            }
            this._sync(fresh);
            return GLib.SOURCE_REMOVE;
        });
    }

    _sync(value) {
        const active = this._proxy?.get_cached_property('ActiveProfile')?.unpack() ?? null;
        const profile = ppdProfileToSet(value, active);
        if (!profile)
            return;
        this._proxy.call('org.freedesktop.DBus.Properties.Set',
            new GLib.Variant('(ssv)', [PPD_NAME, 'ActiveProfile', new GLib.Variant('s', profile)]),
            Gio.DBusCallFlags.NONE, -1, null, (p, res) => {
                try {
                    p.call_finish(res);
                } catch (e) {
                    this._warnOnce('set', `could not set the power profile (${e.message})`);
                }
            });
    }

    // Logs once per kind of problem; returns whether it logged.
    _warnOnce(kind, message) {
        if (this._warned.has(kind))
            return false;
        this._warned.add(kind);
        console.warn(`glassdesk: ${message}`);
        return true;
    }
}
