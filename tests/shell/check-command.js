// In-shell check for the host and the command widget (plan Task 6, step 6).
import GLib from 'gi://GLib';

import {cards, extension, runChecks, screenshot, sleep, texts, waitFor, worstStall} from './harness.js';

export const METRICS = {};

function alive(marker) {
    const [, out] = GLib.spawn_sync(null, ['pgrep', '-f', '--', marker], null, GLib.SpawnFlags.SEARCH_PATH, null);
    return new TextDecoder().decode(out).trim() !== '';
}

export async function run() {
    await runChecks(async r => {
        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        const settings = ext.stateObj.getSettings();
        settings.set_string('widgets', JSON.stringify([
            {id: 'hang', widget: 'command', corner: 'top-left', options: {command: 'sleep 30', label: 'HANG', timeout: 2}},
            {id: 'flood', widget: 'command', corner: 'top-left', options: {command: 'seq 100', label: 'SEQ'}},
            {id: 'broken', widget: 'nope', corner: 'top-left'},
        ]));
        r.check('two cards appear (unknown widget skipped)', await waitFor(() => cards().length === 2), `${cards().length} cards`);

        const stall = await worstStall(3500);
        r.check('shell stays responsive while a command hangs', stall < 100, `worst gap ${stall.toFixed(1)} ms`);
        const [hang, flood] = cards().sort((a, b) => a.y - b.y);
        r.check('hanging command shows "timed out"', texts(hang).includes('timed out'), JSON.stringify(texts(hang)));
        r.check('long output cut to 6 lines + …', texts(flood).includes('1\n2\n3\n4\n5\n6…'), JSON.stringify(texts(flood)));
        r.check('second card stacks below the first', flood.y > hang.y + hang.height, `${hang.y}+${hang.height} vs ${flood.y}`);
        await screenshot('command');

        // Changing one widget's options rebuilds only that card; the other keeps running untouched.
        const list = JSON.parse(settings.get_string('widgets'));
        list[1].options = {command: 'echo changed', label: 'SEQ'};
        settings.set_string('widgets', JSON.stringify(list));
        r.check('option change applies without reload',
            await waitFor(() => cards().some(c => texts(c).includes('changed')), 3000), JSON.stringify(cards().map(texts)));
        r.check('unchanged card is kept, not rebuilt', cards().includes(hang));

        settings.set_boolean('show-widgets', false);
        r.check('show-widgets=false removes cards', await waitFor(() => cards().length === 0, 3000));
        settings.set_boolean('show-widgets', true);
        r.check('show-widgets=true brings them back', await waitFor(() => cards().length === 2, 5000));

        // Removing a card stops the command it is running, children included.
        settings.set_string('widgets', JSON.stringify([
            {id: 'slow', widget: 'command', corner: 'top-left', options: {command: 'sleep 23.4565 | cat', label: 'SLOW', timeout: 60}},
        ]));
        r.check('slow command starts', await waitFor(() => alive('sleep 23.4565'), 5000));
        settings.set_string('widgets', '[]');
        r.check('removing the card stops its command', await waitFor(() => !alive('sleep 23.4565'), 2000));

        settings.set_string('widgets', '{corrupt');
        await sleep(500);
        r.check('corrupt widgets JSON clears cards without crashing', cards().length === 0);

        ext.stateObj?.disable?.();
    });
}
