// A fake MPRIS player exported on the session bus, for tests (gjs unit tests and in-shell checks).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const XML = `<node><interface name="org.mpris.MediaPlayer2.Player">
  <method name="PlayPause"/><method name="Next"/><method name="Previous"/>
  <method name="SetPosition"><arg type="o" direction="in"/><arg type="x" direction="in"/></method>
  <property name="PlaybackStatus" type="s" access="read"/>
  <property name="Metadata" type="a{sv}" access="read"/>
  <property name="Position" type="x" access="read"/>
  <signal name="Seeked"><arg type="x"/></signal>
</interface></node>`;

export class FakePlayer {
    constructor(name = 'org.mpris.MediaPlayer2.gdtest') {
        this.name = name;
        this.status = 'Paused';
        this.calls = [];
        this.position = 5000000;
        this.length = 200000000;
        this.title = 'Song';
        this._obj = Gio.DBusExportedObject.wrapJSObject(XML, this);
        this._obj.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
        this._own = 0;
    }

    get PlaybackStatus() {
        return this.status;
    }

    get Metadata() {
        return {
            'xesam:title': new GLib.Variant('s', this.title),
            'xesam:artist': new GLib.Variant('as', ['Artist']),
            'mpris:length': new GLib.Variant('x', this.length),
            'mpris:trackid': new GLib.Variant('o', '/track/1'),
        };
    }

    get Position() {
        return this.position;
    }

    PlayPause() {
        this.calls.push('PlayPause');
    }

    Next() {
        this.calls.push('Next');
    }

    Previous() {
        this.calls.push('Previous');
    }

    SetPosition(track, pos) {
        this.calls.push(`SetPosition ${track} ${pos}`);
    }

    setStatus(s) {
        this.status = s;
        this._obj.emit_property_changed('PlaybackStatus', new GLib.Variant('s', s));
    }

    appear() {
        return new Promise(r => {
            this._own = Gio.bus_own_name_on_connection(Gio.DBus.session, this.name, Gio.BusNameOwnerFlags.NONE, () => r(), null);
        });
    }

    quit() {
        Gio.bus_unown_name(this._own);
        this._own = 0;
    }

    destroy() {
        if (this._own)
            this.quit();
        this._obj.unexport();
    }
}

