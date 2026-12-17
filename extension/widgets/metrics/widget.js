// Metrics widget: one row per source (label, value, thin bar). A row whose source is missing is hidden.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {Widget} from '../../lib/widget.js';
import {cpuPercent, formatBytes, formatRate, gpuBusyPercent, parseMeminfo, parseNetDev, parseStat, rate} from '../../lib/metrics-parse.js';
import {
    findBattery, findGpuIdleCounter, findTempSensor, findWifi, readBattery, readCounter, readDisk, readProc, readTempC,
} from '../../lib/metrics-sources.js';

const ROOT = '/';
// The default UI font has no arrows, and the fallback is a colour emoji; DejaVu Sans draws plain ones.
const ARROW_DOWN = '<span font_family="DejaVu Sans">↓</span>';
const ARROW_UP = '<span font_family="DejaVu Sans">↑</span>';

class Row {
    constructor(box, label, withBar) {
        this.actor = new St.BoxLayout({style_class: 'gd-metric', orientation: Clutter.Orientation.VERTICAL, visible: false});
        const line = new St.BoxLayout({style_class: 'gd-metric-line'});
        const heading = new St.Label({text: label, style_class: 'gd-label', y_align: Clutter.ActorAlign.CENTER});
        heading.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        line.add_child(heading);
        line.add_child(new St.Widget({x_expand: true}));
        this.value = new St.Label({style_class: 'gd-metric-value', y_align: Clutter.ActorAlign.CENTER});
        this.extra = new St.Label({style_class: 'gd-metric-extra', y_align: Clutter.ActorAlign.CENTER});
        line.add_child(this.value);
        line.add_child(this.extra);
        this.actor.add_child(line);
        this.fraction = 0;
        if (withBar) {
            // A horizontal box packs the fill from the left edge; its width is set from the fraction.
            this.track = new St.BoxLayout({style_class: 'gd-bar', x_expand: true});
            this.fill = new St.Widget({style_class: 'gd-bar-fill'});
            this.track.add_child(this.fill);
            this.track.connect('notify::width', () => this._sizeFill());
            this.actor.add_child(this.track);
        }
        box.add_child(this.actor);
    }

    // Shows the row with these values (Pango markup), or hides it when value is null.
    set(value, extra = '', fraction = null) {
        this.actor.visible = value !== null;
        if (value === null)
            return;
        this.value.clutter_text.set_markup(value);
        this.extra.clutter_text.set_markup(extra);
        this.extra.visible = !!extra;
        if (this.track && fraction !== null) {
            this.fraction = Math.max(0, Math.min(1, fraction));
            this._sizeFill();
        }
    }

    _sizeFill() {
        this.fill.width = Math.round(this.track.width * this.fraction);
    }
}

export default class MetricsWidget extends Widget {
    get interval() {
        return this.options.interval;
    }

    build(box) {
        const o = this.options;
        this._rows = {
            battery: o['show-battery'] ? new Row(box, 'BATTERY', true) : null,
            cpu: o['show-cpu'] ? new Row(box, 'CPU', true) : null,
            gpu: o['show-gpu'] ? new Row(box, 'GPU', true) : null,
            memory: o['show-memory'] ? new Row(box, 'MEMORY', true) : null,
            disk: o['show-disk'] ? new Row(box, 'DISK', true) : null,
            network: o['show-network'] ? new Row(box, 'WI-FI', false) : null,
        };
        this._prevStat = null;
        this._prevGpu = null;
        this._prevNet = null;
        this._sources = null;
    }

    // Looks up which battery, sensor and interface to use, once.
    async _findSources() {
        const iface = this.options.interface;
        const [battery, sensor, gpu, wifi] = await Promise.all([
            this._rows.battery ? findBattery(ROOT) : null,
            this._rows.cpu || this._rows.gpu ? findTempSensor(ROOT) : null,
            this._rows.gpu ? findGpuIdleCounter(ROOT) : null,
            this._rows.network && iface === 'auto' ? findWifi(ROOT) : iface,
        ]);
        return {battery, sensor, gpu, wifi: this._rows.network ? wifi : null};
    }

    async update() {
        this._sources ??= await this._findSources();
        if (!this._rows)
            return;
        const s = this._sources;
        const r = this._rows;
        const [bat, stat, temp, gpuIdle, mem, disk, net] = await Promise.all([
            r.battery && s.battery ? readBattery(ROOT, s.battery) : null,
            r.cpu ? readProc(ROOT, 'stat') : null,
            (r.cpu || r.gpu) && s.sensor ? readTempC(s.sensor) : null,
            r.gpu && s.gpu ? readCounter(s.gpu) : null,
            r.memory ? readProc(ROOT, 'meminfo') : null,
            r.disk ? readDisk(this.options['disk-path']) : null,
            r.network && s.wifi ? readProc(ROOT, 'net/dev') : null,
        ]);
        if (!this._rows)
            return; // destroyed while reading

        if (r.battery)
            r.battery.set(bat ? `${bat.percent}%` : null, bat?.status ?? '', bat ? bat.percent / 100 : 0);

        if (r.cpu) {
            const cur = stat ? parseStat(stat) : null;
            if (cur && cur.total > 0) {
                const pct = this._prevStat ? cpuPercent(this._prevStat, cur) : 0;
                r.cpu.set(`${pct}%`, temp !== null ? `${temp}°C` : '', pct / 100);
            } else {
                r.cpu.set(null);
            }
            this._prevStat = cur;
        }

        if (r.gpu) {
            // Integrated GPUs have no sensor of their own; the temperature is the shared chip's.
            const cur = gpuIdle !== null ? {idleMs: gpuIdle, timeMs: GLib.get_monotonic_time() / 1000} : null;
            if (cur) {
                const pct = (this._prevGpu ? gpuBusyPercent(this._prevGpu, cur) : null) ?? 0;
                r.gpu.set(`${pct}%`, temp !== null ? `${temp}°C chip` : '', pct / 100);
            } else {
                r.gpu.set(null);
            }
            this._prevGpu = cur;
        }

        if (r.memory) {
            const m = mem ? parseMeminfo(mem) : null;
            if (m && m.totalKb > 0)
                r.memory.set(formatBytes(m.usedKb * 1024), `/ ${formatBytes(m.totalKb * 1024)}`, m.usedKb / m.totalKb);
            else
                r.memory.set(null);
        }

        if (r.disk) {
            if (disk)
                r.disk.set(formatBytes(disk.usedBytes), `/ ${formatBytes(disk.totalBytes)}`, disk.usedBytes / disk.totalBytes);
            else
                r.disk.set(null);
        }

        if (r.network) {
            const cur = net ? parseNetDev(net, s.wifi) : null;
            const now = GLib.get_monotonic_time() / 1e6;
            if (cur) {
                const p = this._prevNet;
                const down = p ? rate(p.rx, cur.rx, now - p.time) : 0;
                const up = p ? rate(p.tx, cur.tx, now - p.time) : 0;
                r.network.set(`${ARROW_DOWN} ${formatRate(down)}`, `${ARROW_UP} ${formatRate(up)}`);
                this._prevNet = {...cur, time: now};
            } else {
                r.network.set(null);
                this._prevNet = null;
            }
        }
    }

    destroy() {
        this._rows = null;
    }
}
