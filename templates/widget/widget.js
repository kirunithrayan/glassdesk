// A starting point for your own widget. Copy this folder to extension/widgets/<your-id>/, set "id" in
// manifest.json to the same <your-id>, and change the three marked places below.
// Guide: docs/writing-a-widget.md
import St from 'gi://St';

import {Widget} from '../../lib/widget.js';

export default class HelloWidget extends Widget {
    // Seconds between update() calls. 0 = update() runs once, after build().
    get interval() {
        return 0;
    }

    // 1. DRAW: create your labels, icons and boxes once, inside `box` (the glass card).
    build(box) {
        this._label = new St.Label({style_class: 'gd-label', text: 'HELLO'});
        this._text = new St.Label({text: ''});
        box.add_child(this._label);
        box.add_child(this._text);
    }

    // 2. UPDATE: refresh what the card shows. Options from manifest.json are in this.options.
    // Never block here: read files and run commands with the async helpers in lib/files.js and
    // lib/proc.js (you may make this method async).
    update() {
        this._text.text = this.options.text;
    }

    // 3. CLEAN UP: stop anything you started (timers, signal connections, downloads).
    // The card and everything in it are destroyed for you afterwards.
    destroy() {
        this._text = null;
    }
}
