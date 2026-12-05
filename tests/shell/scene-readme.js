// Stages the README screenshot in a headless GNOME Shell: a generated wallpaper, the Glassdesk-Dark theme,
// the metrics card with demo values (never this machine's hardware) and the Spotify card expanded, playing
// a made-up song with made-up lyrics. Run by tools/readme-screenshot.sh; not part of the test suite.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {cards, extension, runChecks, screenshot, sleep, waitFor} from './harness.js';
import {FakePlayer} from '../js/fake-player.js';

export const METRICS = {};

const LRC = [
    '[00:30.00]Streetlights hum a tune in blue',
    '[00:34.00]Glass on the window, frost on the view',
    '[00:38.00]Every hour folds into two',
    '[00:42.00]I keep the radio on for you',
    '[00:46.00]Slow lights, low lights, drifting through',
    '[00:50.00]Glass hours, glass hours',
    '[00:54.00]Nothing breaks the way we do',
    '[00:58.00]',
].join('\n');

export async function run() {
    await runChecks(async r => {
        const shots = GLib.getenv('GD_TEST_SHOTS');
        const uri = GLib.filename_to_uri(`${shots}/wall.jpg`, null);
        const bg = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        bg.set_string('picture-uri', uri);
        bg.set_string('picture-uri-dark', uri);
        bg.set_string('picture-options', 'zoom');
        Main.setThemeStylesheet(`${GLib.getenv('GD_REPO')}/theme/Glassdesk-Dark/gnome-shell/gnome-shell.css`);
        Main.loadTheme();

        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;

        const dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'glassdesk', 'lyrics']);
        GLib.mkdir_with_parents(dir, 0o755);
        const name = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, '/track/1', -1);
        GLib.file_set_contents(`${dir}/${name}.json`, JSON.stringify({v: 2, synced: LRC, plain: ''}));

        const fake = new FakePlayer('org.mpris.MediaPlayer2.spotify');
        Object.defineProperty(fake, 'Metadata', {get: () => ({
            'xesam:title': new GLib.Variant('s', 'Glass Hours'),
            'xesam:artist': new GLib.Variant('as', ['The Night Arcade']),
            'xesam:album': new GLib.Variant('s', 'Low Lights'),
            'mpris:length': new GLib.Variant('x', 214000000),
            'mpris:trackid': new GLib.Variant('o', '/track/1'),
            'mpris:artUrl': new GLib.Variant('s', GLib.filename_to_uri(`${shots}/cover.png`, null)),
        })});
        fake.status = 'Playing';
        fake.position = 46500000;
        await fake.appear();

        ext.stateObj.getSettings().set_string('widgets', JSON.stringify([
            {id: 'metrics-1', widget: 'metrics', corner: 'top-left', offsetX: 32, offsetY: 64},
            {id: 'spotify-1', widget: 'spotify', corner: 'top-right', offsetX: 32, offsetY: 64,
                options: {'expanded-width': 330}},
        ]));
        r.check('two cards appear', !!await waitFor(() => cards().length === 2, 10000));
        await sleep(2500);

        // Demo values in place of this machine's readings.
        const host = ext.stateObj._host;
        const metrics = host._entries.get('metrics-1');
        GLib.source_remove(metrics.timer);
        metrics.timer = 0;
        const rows = metrics.widget._rows;
        rows.battery?.set('82%', 'Discharging', 0.82);
        rows.cpu?.set('14%', '46°C', 0.14);
        rows.memory?.set('5.8 GB', '/ 16 GB', 0.36);
        rows.disk?.set('212 GB', '/ 512 GB', 0.41);

        host._entries.get('spotify-1').widget.setExpanded(true);
        await sleep(2000);
        const file = await screenshot('readme');
        r.check('screenshot written', GLib.file_test(file, GLib.FileTest.EXISTS), file);
        ext.stateObj?.disable?.();
    });
}
