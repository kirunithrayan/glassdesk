// Command widget: runs `sh -c <command>` every `interval` seconds and shows the first lines of its output.
import Gio from 'gi://Gio';
import St from 'gi://St';

import {Widget} from '../../lib/widget.js';
import {formatOutput} from '../../lib/output.js';
import {runCommand} from '../../lib/proc.js';

export default class CommandWidget extends Widget {
    get interval() {
        return this.options.interval;
    }

    build(box) {
        box.add_child(new St.Label({text: this.options.label, style_class: 'gd-label'}));
        this._output = new St.Label({text: '…', style_class: 'gd-command-output'});
        this._output.clutter_text.line_wrap = true;
        box.add_child(this._output);
        this._cancellable = new Gio.Cancellable();
    }

    async update() {
        const r = await runCommand(['sh', '-c', this.options.command], this.options.timeout, this._cancellable);
        if (!this._output)
            return; // destroyed while the command ran
        const text = r.ok ? formatOutput(r.stdout) : formatOutput(r.error, 2, 120);
        this._output.text = text || '(no output)';
        if (r.ok && text)
            this._output.remove_style_class_name('gd-dim');
        else
            this._output.add_style_class_name('gd-dim');
    }

    destroy() {
        this._cancellable?.cancel(); // stops a command that is still running
        this._cancellable = null;
        this._output = null;
    }
}
