// A media player on the session bus (MPRIS). Follows the player as it starts, quits and restarts.
// Emits 'changed' when status or metadata change (including the player closing) and 'position'
// when a fresh position arrives (polled once a second while the player runs).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const OBJ_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const POLL_SECONDS = 1;

export class MprisPlayer {
    constructor(busName) {
        this.busName = busName;
        this.status = 'closed';
        this.meta = {};
        this._position = 0;
        this._posAt = 0;
        this._proxy = null;
        this._proxyIds = [];
        this._pollId = 0;
        this._generation = 0;
        this._handlers = new Map();
        this._nextHandler = 1;
        this._watchId = Gio.bus_watch_name(Gio.BusType.SESSION, busName, Gio.BusNameWatcherFlags.NONE,
            () => this._connectProxy(), () => this._disconnectProxy());
    }

    connect(signal, fn) {
        const id = this._nextHandler++;
        this._handlers.set(id, {signal, fn});
        return id;
    }

    disconnect(id) {
        this._handlers.delete(id);
    }

    _emit(signal) {
        for (const {signal: s, fn} of [...this._handlers.values()]) {
            if (s !== signal)
                continue;
            try {
                fn(this);
            } catch (e) {
                logError(e, `mpris ${signal} handler`);
            }
        }
    }

    // Position in µs; between polls it is extrapolated while playing.
    position() {
        let pos = this._position;
        if (this.status === 'Playing' && this._posAt)
            pos += GLib.get_monotonic_time() - this._posAt;
        const length = this.meta['mpris:length'] || 0;
        return length ? Math.min(pos, length) : pos;
    }

    // Shows a new position right away (after a seek), before the player confirms it.
    setLocalPosition(us) {
        this._position = us;
        this._posAt = GLib.get_monotonic_time();
    }

    // Calls a Player method. Resolves true when the player accepted it, false otherwise.
    call(method, params = null) {
        if (!this._proxy)
            return Promise.resolve(false);
        return new Promise(resolve => {
            this._proxy.call(method, params, Gio.DBusCallFlags.NONE, 2000, null, (proxy, res) => {
                let ok = true;
                try {
                    proxy.call_finish(res);
                } catch {
                    ok = false; // e.g. no previous track
                }
                this._fetchPosition();
                resolve(ok);
            });
        });
    }

    _connectProxy() {
        const generation = ++this._generation;
        Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_AUTO_START,
            null, this.busName, OBJ_PATH, PLAYER_IFACE, null, (src, res) => {
                let proxy;
                try {
                    proxy = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;
                }
                if (generation !== this._generation)
                    return; // the player quit (or we were destroyed) meanwhile
                this._proxy = proxy;
                this._proxyIds = [
                    proxy.connect('g-properties-changed', () => this._readProps()),
                    proxy.connect('g-signal', (_p, _sender, name) => {
                        if (name === 'Seeked')
                            this._fetchPosition();
                    }),
                ];
                this._pollId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, POLL_SECONDS, () => {
                    this._fetchPosition();
                    return GLib.SOURCE_CONTINUE;
                });
                this._readProps();
            });
    }

    _disconnectProxy() {
        this._generation++;
        this._dropProxy();
        const wasOpen = this.status !== 'closed';
        this.status = 'closed';
        this.meta = {};
        this._position = 0;
        this._posAt = 0;
        if (wasOpen)
            this._emit('changed');
    }

    _dropProxy() {
        if (this._pollId)
            GLib.source_remove(this._pollId);
        this._pollId = 0;
        for (const id of this._proxyIds)
            this._proxy?.disconnect(id);
        this._proxyIds = [];
        this._proxy = null;
    }

    _readProps() {
        if (!this._proxy)
            return;
        const status = this._proxy.get_cached_property('PlaybackStatus');
        const meta = this._proxy.get_cached_property('Metadata');
        this.status = status ? status.unpack() : 'Stopped';
        this.meta = meta ? meta.recursiveUnpack() : {};
        this._emit('changed');
        this._fetchPosition();
    }

    // Position is not cached by the proxy (players don't signal it), so ask for it.
    _fetchPosition() {
        const proxy = this._proxy;
        if (!proxy)
            return;
        proxy.call('org.freedesktop.DBus.Properties.Get', new GLib.Variant('(ss)', [PLAYER_IFACE, 'Position']),
            Gio.DBusCallFlags.NONE, 1000, null, (p, res) => {
                try {
                    const [value] = p.call_finish(res).deepUnpack();
                    if (proxy !== this._proxy)
                        return;
                    this._position = Number(value.unpack());
                    this._posAt = GLib.get_monotonic_time();
                } catch {
                    return;
                }
                this._emit('position');
            });
    }

    destroy() {
        this._handlers.clear();
        if (this._watchId)
            Gio.bus_unwatch_name(this._watchId);
        this._watchId = 0;
        this._generation++;
        this._dropProxy();
    }
}
