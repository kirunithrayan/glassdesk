// The widget host: finds widgets, builds a card per enabled instance, places the cards on the desktop
// layer (behind windows), runs each widget's timer, and keeps one broken widget from affecting the rest.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {createCard} from './card.js';
import {defaultInstance, loadInstances, serializeInstances} from './config.js';
import {listDir, loadText} from './files.js';
import {validateManifest} from './manifest.js';
import {layoutCards} from './placement.js';

const DEFAULT_WIDGETS = ['metrics', 'spotify'];

function log(msg) {
    console.log(`glassdesk: ${msg}`);
}

export class Host {
    constructor(extension, settings) {
        this._extension = extension;
        this._settings = settings;
        this._manifests = new Map();
        this._entries = new Map(); // instance id -> {key, instance, card, widget, timer, busy, signals}
        this._order = [];
        this._settingsIds = [];
        this._monitorsId = 0;
        this._laterId = 0;
        this._generation = 0;
    }

    enable() {
        const generation = ++this._generation;
        this._settingsIds = [
            this._settings.connect('changed::widgets', () => this._reload()),
            this._settings.connect('changed::show-widgets', () => this._reload()),
        ];
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this.relayout());
        this._discover().then(() => {
            if (generation !== this._generation)
                return;
            this._seedDefaults();
            this._reload();
        }).catch(e => logError(e, 'glassdesk: widget discovery failed'));
    }

    disable() {
        this._generation++;
        for (const id of this._settingsIds)
            this._settings.disconnect(id);
        this._settingsIds = [];
        if (this._monitorsId)
            Main.layoutManager.disconnect(this._monitorsId);
        this._monitorsId = 0;
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
        for (const id of [...this._entries.keys()])
            this._removeEntry(id);
        this._order = [];
        this._manifests.clear();
    }

    // Reads every widgets/<id>/manifest.json. A folder whose manifest is missing or invalid is skipped.
    async _discover() {
        const root = GLib.build_filenamev([this._extension.path, 'widgets']);
        for (const name of await listDir(root)) {
            const text = await loadText(GLib.build_filenamev([root, name, 'manifest.json']));
            if (text === null)
                continue;
            let manifest;
            try {
                manifest = JSON.parse(text);
            } catch (e) {
                log(`widgets/${name}/manifest.json is not valid JSON: ${e.message}`);
                continue;
            }
            const {ok, errors} = validateManifest(manifest);
            if (!ok || manifest.id !== name) {
                log(`widgets/${name}: ${ok ? 'manifest id must match the folder name' : errors.join('; ')}`);
                continue;
            }
            this._manifests.set(name, manifest);
        }
    }

    // On the very first enable (the key was never written), start with the metrics and Spotify cards.
    _seedDefaults() {
        if (this._settings.get_user_value('widgets') !== null)
            return;
        const instances = DEFAULT_WIDGETS.filter(id => this._manifests.has(id))
            .map(id => defaultInstance(this._manifests.get(id)));
        if (instances.length)
            this._settings.set_string('widgets', serializeInstances(instances));
    }

    _reload() {
        if (!this._manifests.size)
            return;
        const show = this._settings.get_boolean('show-widgets');
        const {instances, warnings} = loadInstances(this._settings.get_string('widgets'), this._manifests);
        for (const w of warnings)
            log(w);
        const wanted = show ? instances.filter(i => i.enabled) : [];

        // Rebuild only the instances whose settings changed; keep the others running untouched.
        const wantedIds = new Set(wanted.map(i => i.id));
        for (const id of [...this._entries.keys()]) {
            const entry = this._entries.get(id);
            const next = wanted.find(i => i.id === id);
            if (!wantedIds.has(id) || JSON.stringify(next) !== entry.key)
                this._removeEntry(id);
        }
        this._order = wanted.map(i => i.id);
        for (const instance of wanted) {
            if (!this._entries.has(instance.id))
                this._addEntry(instance).catch(e => logError(e, `glassdesk: ${instance.id}`));
        }
        this.relayout();
    }

    async _addEntry(instance) {
        const manifest = this._manifests.get(instance.widget);
        const card = createCard();
        if (manifest.width)
            card.set_style(`width: ${manifest.width}px;`);
        const entry = {key: JSON.stringify(instance), instance, card, widget: null, timer: 0, busy: false, signals: []};
        this._entries.set(instance.id, entry);

        const group = Main.layoutManager._backgroundGroup;
        group.add_child(card);
        group.set_child_above_sibling(card, null);
        entry.signals.push(card.connect('notify::width', () => this.relayout()));
        entry.signals.push(card.connect('notify::height', () => this.relayout()));
        entry.signals.push(card.connect('button-release-event', (_actor, event) => this._onClick(entry, event)));

        let WidgetClass;
        try {
            const path = GLib.build_filenamev([this._extension.path, 'widgets', instance.widget, 'widget.js']);
            WidgetClass = (await import(GLib.filename_to_uri(path, null))).default;
        } catch (e) {
            this._fail(entry, e);
            return;
        }
        if (this._entries.get(instance.id) !== entry)
            return; // removed while the module was loading

        try {
            entry.widget = new WidgetClass({card, options: instance.options, extension: this._extension});
            entry.widget.build(card);
        } catch (e) {
            this._fail(entry, e);
            return;
        }
        this._tick(entry);
        const interval = entry.widget.interval;
        if (interval > 0) {
            entry.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, interval, () => {
                this._tick(entry);
                return GLib.SOURCE_CONTINUE;
            });
        }
        this.relayout();
    }

    // Runs one update; skips while the previous async update is still running.
    _tick(entry) {
        if (entry.busy || !entry.widget)
            return;
        let result;
        try {
            result = entry.widget.update();
        } catch (e) {
            this._fail(entry, e);
            return;
        }
        if (result instanceof Promise) {
            entry.busy = true;
            result.then(() => {
                entry.busy = false;
            }, e => {
                entry.busy = false;
                if (this._entries.get(entry.instance.id) === entry)
                    this._fail(entry, e);
            });
        }
    }

    _onClick(entry, event) {
        try {
            return entry.widget?.onClick(event) ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        } catch (e) {
            this._fail(entry, e);
            return Clutter.EVENT_PROPAGATE;
        }
    }

    // A widget that throws is logged with its instance id and replaced by an error note; others keep running.
    _fail(entry, error) {
        if (this._entries.get(entry.instance.id) !== entry)
            return; // already removed
        logError(error, `glassdesk: widget ${entry.instance.id} failed`);
        this._stopWidget(entry);
        entry.card.destroy_all_children();
        entry.card.add_child(new St.Label({text: 'Widget error', style_class: 'gd-error'}));
        this.relayout();
    }

    _stopWidget(entry) {
        if (entry.timer)
            GLib.source_remove(entry.timer);
        entry.timer = 0;
        const widget = entry.widget;
        entry.widget = null;
        try {
            widget?.destroy();
        } catch (e) {
            logError(e, `glassdesk: widget ${entry.instance.id} failed to clean up`);
        }
    }

    _removeEntry(id) {
        const entry = this._entries.get(id);
        if (!entry)
            return;
        this._entries.delete(id);
        this._stopWidget(entry);
        for (const sig of entry.signals)
            entry.card.disconnect(sig);
        entry.card.destroy();
    }

    // Coalesces size and monitor changes into one placement pass before the next frame.
    relayout() {
        if (this._laterId)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            this._place();
            return GLib.SOURCE_REMOVE;
        });
    }

    _place() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const cards = this._order.map(id => this._entries.get(id)).filter(Boolean).map(e => ({
            id: e.instance.id,
            corner: e.instance.corner,
            offsetX: e.instance.offsetX,
            offsetY: e.instance.offsetY,
            width: e.card.width,
            height: e.card.height,
        }));
        for (const [id, pos] of layoutCards(monitor, scale, cards))
            this._entries.get(id).card.set_position(pos.x, pos.y);
    }
}
