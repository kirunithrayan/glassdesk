// The widget template works when copied as a new widget (plan Task 13): card appears with its text.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {UUID, cards, extension, runChecks, sleep, texts, waitFor} from './harness.js';

export const METRICS = {};

function copyDir(src, dest) {
    GLib.mkdir_with_parents(dest, 0o755);
    const e = Gio.File.new_for_path(src).enumerate_children('standard::name', 0, null);
    for (let i = e.next_file(null); i; i = e.next_file(null)) {
        Gio.File.new_for_path(`${src}/${i.get_name()}`).copy(
            Gio.File.new_for_path(`${dest}/${i.get_name()}`), Gio.FileCopyFlags.OVERWRITE, null, null);
    }
}

export async function run() {
    await runChecks(async r => {
        let ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        copyDir(`${GLib.getenv('GD_REPO')}/templates/widget`, `${ext.path}/widgets/hello`);
        Main.extensionManager.disableExtension(UUID);
        await sleep(300);
        Main.extensionManager.enableExtension(UUID);
        ext = await extension();
        ext.stateObj.getSettings().set_string('widgets', JSON.stringify([
            {id: 'hello-1', widget: 'hello', corner: 'bottom-right'},
            {id: 'hello-2', widget: 'hello', corner: 'bottom-right', options: {text: 'Second card'}},
        ]));
        r.check('template card shows its default text',
            await waitFor(() => cards().some(c => texts(c).includes('Hello from Glassdesk')), 5000),
            JSON.stringify(cards().map(texts)));
        r.check('the text option works', cards().some(c => texts(c).includes('Second card')));
    });
}
