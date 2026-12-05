// In-shell check for the Spotify widget (plan Task 8) with a fake MPRIS player and a pre-seeded lyrics cache.
import GLib from 'gi://GLib';
import {cards, extension, runChecks, screenshot, sleep, texts, waitFor, worstStall} from './harness.js';
import {FakePlayer} from '../js/fake-player.js';

export const METRICS = {};

const LRC = '[00:10.00]first line\n[00:12.00]second line\n[00:14.00]third line\n[00:30.00]fourth line';

function seedLyrics(key) {
    const dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'glassdesk', 'lyrics']);
    GLib.mkdir_with_parents(dir, 0o755);
    const name = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, key, -1);
    GLib.file_set_contents(`${dir}/${name}.json`, JSON.stringify({synced: LRC, plain: ''}));
}

export async function run() {
    await runChecks(async r => {
        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        seedLyrics('/track/1');
        const fake = new FakePlayer('org.mpris.MediaPlayer2.gdfake');
        const settings = ext.stateObj.getSettings();
        settings.set_string('widgets', JSON.stringify([
            {id: 'sp', widget: 'spotify', corner: 'top-right', options: {player: 'gdfake'}},
        ]));
        const card = await waitFor(() => cards()[0]);
        r.check('card appears', !!card);
        if (!card)
            return;
        r.check('closed player says Not playing',
            await waitFor(() => texts(card).includes('Not playing') && texts(card).includes('Press ▶ to open Gdfake'), 3000),
            JSON.stringify(texts(card)));

        fake.status = 'Playing';
        fake.position = 12500000;
        await fake.appear();
        r.check('player appearing shows the song', await waitFor(() => texts(card).includes('Song'), 3000), JSON.stringify(texts(card)));
        r.check('artist shown', texts(card).includes('Artist'));
        r.check('time shown', await waitFor(() => texts(card).includes('0:12') || texts(card).includes('0:13'), 3000), JSON.stringify(texts(card)));

        const widget = ext.stateObj._host._entries.get('sp').widget;
        const collapsed = card.width;
        const stallPromise = worstStall(700);
        widget.setExpanded(true);
        const stall = await stallPromise;
        r.check('expand animation does not stall the shell', stall < 50, `worst gap ${stall.toFixed(1)} ms`);
        r.check('card is wider when expanded', card.width > collapsed + 90, `${collapsed} -> ${card.width}`);
        r.check('current lyric line highlighted', await waitFor(() => {
            const cur = card.get_children().flatMap(function all(a) {
                return [a, ...a.get_children().flatMap(all)];
            }).find(a => a.has_style_class_name?.('gd-sp-lyric-current') && a.visible);
            return cur && cur.text === 'second line';
        }, 3000), JSON.stringify(texts(card)));
        const fill = card.get_children().flatMap(function all(a) {
            return [a, ...a.get_children().flatMap(all)];
        }).find(a => a.has_style_class_name?.('gd-sp-track-fill'));
        const track = card.get_children().flatMap(function all(a) { return [a, ...a.get_children().flatMap(all)]; }).find(a => a.has_style_class_name?.('gd-sp-track'));
        const [fx] = fill?.get_transformed_position() ?? [0];
        const [tx] = track?.get_transformed_position() ?? [-99];
        r.check('progress fill starts at the left of the bar', Math.abs(fx - tx) <= 1, `fill x ${fx}, bar x ${tx}`);
        const right = card.x + card.width;
        await screenshot('spotify-expanded');
        r.check('card stays pinned to the right edge', Math.abs(right - (1920 - 24)) <= 1, `right edge ${right}`);

        fake.quit();
        r.check('player quitting shows Not playing', await waitFor(() => texts(card).includes('Not playing'), 3000));
        await fake.appear();
        r.check('player coming back is picked up', await waitFor(() => texts(card).includes('Song'), 3000));

        widget.setExpanded(false);
        await sleep(600);
        r.check('collapse returns to the narrow card', Math.abs(card.width - collapsed) <= 1, `${collapsed} vs ${card.width}`);
        fake.destroy();
    });
}
