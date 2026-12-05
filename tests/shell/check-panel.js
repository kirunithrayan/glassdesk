// In-shell check: with the Glassdesk-Dark theme, the top bar is see-through, with and without windows.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {runChecks, sleep} from './harness.js';

export const METRICS = {};

function panelAlpha() {
    return Main.panel.get_theme_node().get_background_color().alpha;
}

export async function run() {
    await runChecks(async r => {
        Main.setThemeStylesheet(`${GLib.getenv('GD_REPO')}/theme/Glassdesk-Dark/gnome-shell/gnome-shell.css`);
        Main.loadTheme();
        await sleep(500);
        r.check('top bar is transparent', panelAlpha() === 0, `alpha ${panelAlpha()}`);
        Main.panel.add_style_class_name('solid');
        await sleep(300);
        r.check('top bar stays transparent with a window under it', panelAlpha() === 0, `alpha ${panelAlpha()}`);
        Main.panel.remove_style_class_name('solid');
    });
}
