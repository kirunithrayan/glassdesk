// In-shell check for the performance-mode pop-up: a simulated change shows GNOME's OSD, once.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {extension, runChecks, sleep, texts, waitFor} from './harness.js';

export const METRICS = {};

const osdVisible = () => Main.osdWindowManager._osdWindows.some(w => w.visible);
const osdTexts = () => Main.osdWindowManager._osdWindows.filter(w => w.visible).flatMap(w => texts(w));

// A stand-in power-profiles-daemon on the test's private system bus that records every ActiveProfile set.
const PPD_XML = `<node><interface name="org.freedesktop.UPower.PowerProfiles">
  <property name="ActiveProfile" type="s" access="readwrite"/>
</interface></node>`;

function fakePpd(initial) {
    const fake = {sets: [], active: initial};
    const impl = {
        get ActiveProfile() {
            return fake.active;
        },
        set ActiveProfile(v) {
            fake.active = v;
            fake.sets.push(v);
            exported.emit_property_changed('ActiveProfile', new GLib.Variant('s', v));
        },
    };
    const exported = Gio.DBusExportedObject.wrapJSObject(PPD_XML, impl);
    exported.export(Gio.DBus.system, '/org/freedesktop/UPower/PowerProfiles');
    fake.exported = exported; // held, or GC unexports it mid-check
    Gio.bus_own_name_on_connection(Gio.DBus.system, 'org.freedesktop.UPower.PowerProfiles',
        Gio.BusNameOwnerFlags.NONE, null, null);
    return fake;
}

export async function run() {
    await runChecks(async r => {
        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        const {PowerModeWatcher} = await import(`file://${ext.path}/lib/power-mode.js`);
        // The extension's own watcher reads the machine's real platform_profile and would sync it to the
        // stand-in daemon below, so the checks would depend on the laptop's current mode. Pause it.
        const ownWatcher = ext.stateObj._powerMode;
        ownWatcher?.stop();

        const missing = new PowerModeWatcher(`${GLib.get_home_dir()}/no-such-platform_profile`);
        let ok = true;
        try {
            missing.start();
            missing.stop();
        } catch (e) {
            ok = false;
            r.extra.missingError = e.message;
        }
        r.check('no platform_profile is harmless', ok);

        let shows = 0;
        const realShowAll = Main.osdWindowManager.showAll;
        Main.osdWindowManager.showAll = function (...args) {
            shows++;
            return realShowAll.apply(this, args);
        };
        try {
            await poweredChecks(r, PowerModeWatcher, () => shows);
        } finally {
            Main.osdWindowManager.showAll = realShowAll;
            ownWatcher?.start();
        }
    });
}

async function poweredChecks(r, PowerModeWatcher, shownCount) {

    const path = `${GLib.get_home_dir()}/platform_profile`;
    // Written in place like sysfs (file_set_contents would swap in a new file under the open stream).
    const firmware = v => {
        const io = Gio.File.new_for_path(path).open_readwrite(null);
        io.seek(0, GLib.SeekType.SET, null);
        io.truncate(0, null);
        io.get_output_stream().write_all(new TextEncoder().encode(`${v}\n`), null);
        io.close(null);
    };
    GLib.file_set_contents(path, 'balanced\n');
    const w = new PowerModeWatcher(path);
    w.start();
    await sleep(500);
    r.check('no pop-up for the value read at start', !osdVisible());

    firmware('performance');
    w._changed('performance');
    const shown = await waitFor(() => osdTexts().includes('Performance'), 2000);
    r.check('a change shows the Performance pop-up', !!shown, JSON.stringify(osdTexts()));

    await sleep(2000);
    r.check('the pop-up hides again', !osdVisible());
    w._changed('performance');
    await sleep(500);
    r.check('the same value again shows no pop-up', !osdVisible());
    r.check('the same value twice gives one pop-up', shownCount() === 1, `${shownCount()}`);

    // No power-profiles-daemon on the test's system bus: the sync is skipped, the pop-up still shows.
    firmware('balanced');
    w._changed('balanced');
    const again = await waitFor(() => osdTexts().includes('Balanced'), 2000);
    r.check('pop-up still shows without PPD', !!again, JSON.stringify(osdTexts()));
    await sleep(2000); // let the skipped sync run

    // PPD appears late: the watcher follows its name and syncs from then on.
    const ppd = fakePpd('balanced');
    r.check('watcher connects when PPD appears', !!await waitFor(() => w._proxy, 5000));

    // Fast presses: one set, after the firmware is quiet, with the value re-read at that moment.
    // The last press's event is lost (coalesced): only the re-read sees `performance`.
    w._changed('low-power');
    await sleep(300);
    w._changed('balanced');
    firmware('performance');
    const lostShows = shownCount();
    await sleep(600);
    r.check('no set while changes keep coming', ppd.sets.length === 0, JSON.stringify(ppd.sets));
    await waitFor(() => ppd.sets.length > 0, 3000);
    // That lost event's mode still gets its pop-up when the re-read finds it.
    r.check('a mode found only by the re-read gets a pop-up', shownCount() === lostShows + 1 &&
        osdTexts().includes('Performance'), `${shownCount() - lostShows} ${JSON.stringify(osdTexts())}`);
    await sleep(500);
    r.check('several changes give one set with the value re-read', JSON.stringify(ppd.sets) === '["performance"]',
        JSON.stringify(ppd.sets));
    // The re-read value becomes the last one, so its late event shows no pop-up.
    const before = shownCount();
    w._changed('performance');
    r.check('a re-read value is deduped later', shownCount() === before, `${shownCount() - before}`);

    // quiet has no PPD slot: never written (PPD would turn it into low-power).
    firmware('quiet');
    w._changed('quiet');
    await sleep(2000);
    r.check('quiet gives no set', ppd.sets.length === 1, JSON.stringify(ppd.sets));

    // stop() drops a pending set.
    firmware('balanced');
    w._changed('balanced');
    w.stop();
    r.check('stop() clears the pending timeout', w._timer === 0 && w._watchId === 0 && w._source === 0);
    await sleep(2000);
    r.check('no set after stop()', ppd.sets.length === 1, JSON.stringify(ppd.sets));

    // Starting (or PPD appearing) brings the Power Mode menu in step, without a pop-up.
    ppd.active = 'balanced';
    firmware('performance');
    let sets = ppd.sets.length;
    let shows = shownCount();
    const fresh = new PowerModeWatcher(path);
    fresh.start();
    await waitFor(() => ppd.sets.length > sets, 4000);
    await sleep(1500);
    r.check('start syncs the menu to the firmware once', JSON.stringify(ppd.sets.slice(sets)) === '["performance"]',
        JSON.stringify(ppd.sets.slice(sets)));
    r.check('start sync shows no pop-up', shownCount() === shows, `${shownCount() - shows}`);
    fresh.stop();

    ppd.active = 'balanced';
    firmware('quiet');
    sets = ppd.sets.length;
    shows = shownCount();
    const quiet = new PowerModeWatcher(path);
    quiet.start();
    await waitFor(() => quiet._proxy, 4000);
    await sleep(2500);
    r.check('start with quiet sets nothing', ppd.sets.length === sets && shownCount() === shows,
        JSON.stringify(ppd.sets.slice(sets)));
    quiet.stop();

    // Warnings are once per kind: an earlier one must not hide a later, different one.
    const warned = new PowerModeWatcher(path);
    const logged = [warned._warnOnce('ppd', 'test: first kind'), warned._warnOnce('ppd', 'test: first kind again'),
        warned._warnOnce('read', 'test: second kind')];
    r.check('warnings are once per kind', JSON.stringify(logged) === '[true,false,true]', JSON.stringify(logged));

    // A read that fails inside the watch callback removes the source (else PRI/ERR stays raised and spins).
    const broken = new PowerModeWatcher(path);
    broken.start();
    const id = broken._source;
    broken._stream.close(null);
    const ret = broken._onReady();
    GLib.source_remove(id); // called by hand here, so GLib did not drop it: don't leave it on a closed fd
    r.check('a failed read removes the watch', ret === GLib.SOURCE_REMOVE && broken._source === 0,
        `ret=${ret} source=${broken._source}`);
    broken.stop();

    // The setting switches the extension's own watcher: off stops it (nothing watched, so no pop-up),
    // on starts it again. A watcher on the test's file stands in for the one the extension made.
    const ext = await extension();
    const settings = ext.stateObj.getSettings();
    const realWatcher = ext.stateObj._powerMode;
    realWatcher.stop();
    const live = ext.stateObj._powerMode = new PowerModeWatcher(path);
    try {
        settings.set_boolean('power-mode-popup', true);
        settings.set_boolean('power-mode-popup', false);
        await sleep(200);
        r.check('turning the setting off stops the watcher',
            live._stream === null && live._source === 0 && live._watchId === 0,
            `stream=${live._stream} source=${live._source}`);
        settings.set_boolean('power-mode-popup', true);
        await sleep(200);
        r.check('turning the setting on starts it again', live._stream !== null && live._source !== 0);
        firmware('low-power');
        live._changed('low-power');
        const back = await waitFor(() => osdTexts().length > 0, 2000);
        r.check('a pop-up shows again once the setting is on', !!back, JSON.stringify(osdTexts()));
    } finally {
        live.stop();
        ext.stateObj._powerMode = realWatcher;
        settings.set_boolean('power-mode-popup', true);
    }
}
