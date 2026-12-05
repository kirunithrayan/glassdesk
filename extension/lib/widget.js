// Base class for widgets. A widget lives in extension/widgets/<id>/widget.js and default-exports a subclass.
// See docs/writing-a-widget.md.

export class Widget {
    // card: the St.BoxLayout the widget draws into; options: this instance's options (from manifest.json);
    // extension: the Glassdesk Extension object (path, settings).
    constructor({card, options, extension}) {
        this.card = card;
        this.options = options;
        this.extension = extension;
    }

    // Seconds between update() calls; 0 means no timer.
    get interval() {
        return 0;
    }

    // Create the widget's actors inside box. Called once.
    build(_box) {}

    // Refresh what the widget shows. May return a Promise; the next tick waits for it to settle.
    update() {}

    // A click on the card. Return true when handled.
    onClick(_event) {
        return false;
    }

    // Stop timers, disconnect signals, cancel I/O. The host destroys the card afterwards.
    destroy() {}
}
