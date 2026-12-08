// The Glassdesk settings page, built from the widget manifests. No GNOME Shell imports, so it runs in
// the preferences app (and in tests). Every change writes the whole instance list back to `widgets`.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {defaultInstance, loadInstances, nextInstanceNumber, serializeInstances} from './config.js';
import {CORNERS} from './manifest.js';

const CORNER_NAMES = ['Top left', 'Top right', 'Bottom left', 'Bottom right'];

// `env.desktopIconsOn`: Ubuntu's desktop icons are running; they sit above the cards and catch clicks.
export function buildPrefsPage(settings, manifests, env = {}) {
    const page = new Adw.PreferencesPage({title: 'Widgets', icon_name: 'view-grid-symbolic'});
    if (env.desktopIconsOn) {
        page.set_banner(new Adw.Banner({
            title: 'Desktop icons are on, so clicks on the cards reach the icons instead. ' +
                'Turn them off in Settings → Ubuntu Desktop to use the cards.',
            revealed: true,
        }));
    }
    let instances = [];
    let writing = false;
    let listGroup = null;

    // Show widgets + Add widget
    const top = new Adw.PreferencesGroup();
    const show = new Adw.SwitchRow({title: 'Show widgets', subtitle: 'Turn every card on or off'});
    settings.bind('show-widgets', show, 'active', Gio.SettingsBindFlags.DEFAULT);
    top.add(show);
    const popup = new Adw.SwitchRow({
        title: 'Performance mode pop-up', subtitle: 'Show the new mode when the performance mode changes',
    });
    settings.bind('power-mode-popup', popup, 'active', Gio.SettingsBindFlags.DEFAULT);
    top.add(popup);

    const menu = new Gio.Menu();
    for (const m of [...manifests.values()].sort((a, b) => a.name.localeCompare(b.name)))
        menu.append(m.name, `glassdesk.add::${m.id}`);
    const addButton = new Gtk.MenuButton({
        label: 'Add widget', menu_model: menu, valign: Gtk.Align.CENTER, css_classes: ['suggested-action'],
    });
    top.set_header_suffix(addButton);
    page.add(top);

    const save = () => {
        writing = true;
        settings.set_string('widgets', serializeInstances(instances));
        writing = false;
    };

    const actions = new Gio.SimpleActionGroup();
    const addAction = new Gio.SimpleAction({name: 'add', parameter_type: new GLib.VariantType('s')});
    addAction.connect('activate', (_a, param) => {
        const manifest = manifests.get(param.unpack());
        if (!manifest)
            return;
        instances.push(defaultInstance(manifest, nextInstanceNumber(instances, manifest.id)));
        save();
        rebuild();
    });
    const removeAction = new Gio.SimpleAction({name: 'remove', parameter_type: new GLib.VariantType('s')});
    removeAction.connect('activate', (_a, param) => {
        const id = param.unpack();
        instances = instances.filter(i => i.id !== id);
        save();
        rebuild();
    });
    actions.add_action(addAction);
    actions.add_action(removeAction);
    page.insert_action_group('glassdesk', actions);

    function rebuild() {
        if (listGroup)
            page.remove(listGroup);
        listGroup = new Adw.PreferencesGroup({title: 'Your widgets'});
        page.add(listGroup);

        const {instances: loaded, warnings} = loadInstances(settings.get_string('widgets'), manifests);
        instances = loaded;
        if (warnings.some(w => /not valid JSON|not a JSON array/.test(w))) {
            listGroup.set_description('Your widget list could not be read; adding a widget starts a new list.');
            listGroup.add(new Gtk.Label({label: 'The saved widget list could not be read.', css_classes: ['dim-label']}));
        } else if (!instances.length) {
            listGroup.set_description('No widgets yet. Use “Add widget”.');
        }
        for (const instance of instances)
            listGroup.add(instanceRow(instance, manifests.get(instance.widget), save));
    }

    const changedId = settings.connect('changed::widgets', () => {
        if (!writing)
            rebuild();
    });
    page.connect('destroy', () => settings.disconnect(changedId));
    rebuild();
    return page;
}

function instanceRow(instance, manifest, save) {
    const row = new Adw.ExpanderRow({title: `${manifest.name} (${instance.id})`, subtitle: manifest.description ?? ''});

    const enabled = new Adw.SwitchRow({title: 'Enabled', active: instance.enabled});
    enabled.connect('notify::active', () => {
        instance.enabled = enabled.active;
        save();
    });
    row.add_row(enabled);

    const corner = new Adw.ComboRow({title: 'Corner', model: Gtk.StringList.new(CORNER_NAMES),
        selected: Math.max(0, CORNERS.indexOf(instance.corner))});
    corner.connect('notify::selected', () => {
        instance.corner = CORNERS[corner.selected] ?? instance.corner;
        save();
    });
    row.add_row(corner);

    for (const [key, title] of [['offsetX', 'Distance from the side (px)'], ['offsetY', 'Distance from the top or bottom (px)']]) {
        const spin = Adw.SpinRow.new_with_range(0, 4000, 1);
        spin.title = title;
        spin.value = instance[key];
        spin.connect('notify::value', () => {
            instance[key] = Math.round(spin.value);
            save();
        });
        row.add_row(spin);
    }

    for (const opt of manifest.options ?? [])
        row.add_row(optionRow(opt, instance, save));

    const remove = new Gtk.Button({label: 'Remove', valign: Gtk.Align.CENTER, css_classes: ['destructive-action'],
        action_name: 'glassdesk.remove', action_target: new GLib.Variant('s', instance.id)});
    const removeRow = new Adw.ActionRow({title: 'Remove this widget'});
    removeRow.add_suffix(remove);
    row.add_row(removeRow);
    return row;
}

function optionRow(opt, instance, save) {
    const title = opt.label ?? opt.key;
    const value = instance.options[opt.key];
    const set = v => {
        instance.options[opt.key] = v;
        save();
    };
    switch (opt.type) {
    case 'int': {
        const spin = Adw.SpinRow.new_with_range(opt.min ?? -1e9, opt.max ?? 1e9, 1);
        spin.title = title;
        spin.value = value;
        spin.connect('notify::value', () => set(Math.round(spin.value)));
        return spin;
    }
    case 'bool': {
        const sw = new Adw.SwitchRow({title, active: value});
        sw.connect('notify::active', () => set(sw.active));
        return sw;
    }
    case 'choice': {
        const combo = new Adw.ComboRow({title, model: Gtk.StringList.new(opt.choices.map(String)),
            selected: Math.max(0, opt.choices.indexOf(value))});
        combo.connect('notify::selected', () => set(opt.choices[combo.selected]));
        return combo;
    }
    default: {
        // Strings are saved when the entry's apply button (or Enter) is used, not on every keystroke:
        // a command widget would otherwise run a half-typed command.
        const entry = new Adw.EntryRow({title, text: value, show_apply_button: true});
        entry.connect('apply', () => set(entry.text));
        return entry;
    }
    }
}
