// Glassdesk preferences: one page listing your widgets, built from each widget's manifest.json.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {listDir, loadText} from './lib/files.js';
import {validateManifest} from './lib/manifest.js';
import {buildPrefsPage} from './lib/prefs-page.js';

async function loadManifests(root) {
    const manifests = new Map();
    for (const name of await listDir(root)) {
        const text = await loadText(GLib.build_filenamev([root, name, 'manifest.json']));
        try {
            const m = JSON.parse(text);
            if (validateManifest(m).ok && m.id === name)
                manifests.set(name, m);
        } catch {
            // not a widget folder, or a broken manifest: the shell logs it, the settings skip it
        }
    }
    return manifests;
}

// True when Ubuntu's desktop icons extension is running (asked of GNOME Shell; false if it can't say).
function desktopIconsOn() {
    return new Promise(resolve => {
        Gio.DBus.session.call('org.gnome.Shell.Extensions', '/org/gnome/Shell/Extensions',
            'org.gnome.Shell.Extensions', 'GetExtensionInfo', new GLib.Variant('(s)', ['ding@rastersoft.com']),
            null, Gio.DBusCallFlags.NONE, 2000, null, (conn, res) => {
                try {
                    const [info] = conn.call_finish(res).recursiveUnpack();
                    resolve(info.state === 1); // ACTIVE
                } catch {
                    resolve(false);
                }
            });
    });
}

export default class GlassdeskPrefs extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const manifests = await loadManifests(GLib.build_filenamev([this.path, 'widgets']));
        window.add(buildPrefsPage(this.getSettings(), manifests, {desktopIconsOn: await desktopIconsOn()}));
        window.set_default_size(560, 720);
    }
}
