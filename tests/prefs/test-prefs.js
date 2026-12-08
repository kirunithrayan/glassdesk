// Settings page test: builds the real Adw page against in-memory GSettings and drives its widgets.
// Run by tests/prefs/run.sh (off-screen GTK display via broadway).
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';

import {buildPrefsPage} from '../../extension/lib/prefs-page.js';
import {assertEqual, assertDeepEqual, assertTrue} from '../js/assert.js';

Adw.init();
const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const read = p => JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${here}/../../extension/widgets/${p}/manifest.json`)[1]));
const manifests = new Map([['command', read('command')], ['metrics', read('metrics')]]);

function all(w) {
    const out = [w];
    for (let c = w.get_first_child(); c; c = c.get_next_sibling())
        out.push(...all(c));
    return out;
}
const find = (root, Type, title) => all(root).find(w => w instanceof Type && (title === undefined || w.title === title));
const instances = s => JSON.parse(s.get_string('widgets'));
const spin = () => new Promise(r => GLib.idle_add(GLib.PRIORITY_LOW, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));

function fresh(env = {}) {
    const settings = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.glassdesk'});
    settings.reset('widgets');
    settings.reset('show-widgets');
    const page = buildPrefsPage(settings, manifests, env);
    const win = new Adw.PreferencesWindow();
    win.add(page);
    return {settings, page, win};
}

const tests = {
    'desktop icons on: the page says they catch clicks': async () => {
        const {page} = fresh({desktopIconsOn: true});
        assertTrue(all(page).some(w => w instanceof Adw.Banner && w.revealed && /desktop icons/i.test(w.title)),
            'no desktop icons note');
    },
    'desktop icons off: no note': async () => {
        const {page} = fresh({desktopIconsOn: false});
        assertTrue(!all(page).some(w => w instanceof Adw.Banner && w.revealed), 'note shown');
    },
    'show widgets switch writes the key': async () => {
        const {settings, page} = fresh();
        find(page, Adw.SwitchRow, 'Show widgets').active = false;
        assertEqual(settings.get_boolean('show-widgets'), false);
    },
    'power mode pop-up switch writes the key': async () => {
        const {settings, page} = fresh();
        find(page, Adw.SwitchRow, 'Performance mode pop-up').active = false;
        assertEqual(settings.get_boolean('power-mode-popup'), false);
    },
    'add widget creates numbered instances with defaults': async () => {
        const {settings, page} = fresh();
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'command'));
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'command'));
        await spin();
        assertDeepEqual(instances(settings).map(i => i.id), ['command-1', 'command-2']);
        assertEqual(instances(settings)[0].options.interval, 60);
        assertTrue(!!find(page, Adw.ExpanderRow, 'Command (command-2)'), 'row for command-2');
    },
    'int option spin row writes the option': async () => {
        const {settings, page} = fresh();
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'command'));
        await spin();
        find(page, Adw.SpinRow, 'Run every (seconds)').value = 120;
        assertEqual(instances(settings)[0].options.interval, 120);
    },
    'string option is written on apply, not per keystroke': async () => {
        const {settings, page} = fresh();
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'command'));
        await spin();
        const row = find(page, Adw.EntryRow, 'Command');
        row.text = 'date';
        assertEqual(instances(settings)[0].options.command, 'uptime -p', 'not yet');
        row.emit('apply');
        assertEqual(instances(settings)[0].options.command, 'date');
    },
    'bool option, enabled switch and corner combo': async () => {
        const {settings, page} = fresh();
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'metrics'));
        await spin();
        find(page, Adw.SwitchRow, 'Battery').active = false;
        find(page, Adw.SwitchRow, 'Enabled').active = false;
        find(page, Adw.ComboRow, 'Corner').selected = 3;
        const i = instances(settings)[0];
        assertDeepEqual([i.options['show-battery'], i.enabled, i.corner], [false, false, 'bottom-right']);
    },
    'offset spin rows': async () => {
        const {settings, page} = fresh();
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'metrics'));
        await spin();
        find(page, Adw.SpinRow, 'Distance from the side (px)').value = 40;
        find(page, Adw.SpinRow, 'Distance from the top or bottom (px)').value = 80;
        assertDeepEqual([instances(settings)[0].offsetX, instances(settings)[0].offsetY], [40, 80]);
    },
    'remove deletes the instance': async () => {
        const {settings, page} = fresh();
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'command'));
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'metrics'));
        await spin();
        page.activate_action('glassdesk.remove', new GLib.Variant('s', 'command-1'));
        await spin();
        assertDeepEqual(instances(settings).map(i => i.id), ['metrics-1']);
        assertTrue(!find(page, Adw.ExpanderRow, 'Command (command-1)'), 'row gone');
    },
    'external change rebuilds the list': async () => {
        const {settings, page} = fresh();
        settings.set_string('widgets', '[{"id":"metrics-7","widget":"metrics"}]');
        await spin();
        assertTrue(!!find(page, Adw.ExpanderRow, 'Metrics (metrics-7)'));
    },
    'corrupt settings show a note and adding still works': async () => {
        const {settings, page} = fresh();
        settings.set_string('widgets', '{oops');
        await spin();
        assertTrue(all(page).some(w => w instanceof Gtk.Label && /could not be read/.test(w.label)), 'note shown');
        page.activate_action('glassdesk.add', new GLib.Variant('s', 'command'));
        await spin();
        assertDeepEqual(instances(settings).map(i => i.id), ['command-1']);
    },
};

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
    try {
        await fn();
        print(`PASS test-prefs.js: ${name}`);
    } catch (e) {
        failed++;
        print(`FAIL test-prefs.js: ${name}\n     ${e.message}`);
    }
}
print(`\nprefs: ${Object.keys(tests).length - failed} passed, ${failed} failed`);
System.exit(failed ? 1 : 0);
