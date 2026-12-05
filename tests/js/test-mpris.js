// MprisPlayer against a fake player exported on the (private) session bus: appear, change, quit, come back.
import GLib from 'gi://GLib';
import {assertEqual, assertTrue} from './assert.js';
import {MprisPlayer} from '../../extension/lib/mpris.js';
import {FakePlayer} from './fake-player.js';

const NAME = 'org.mpris.MediaPlayer2.gdtest';
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));
async function until(fn, ms = 3000) {
    const end = Date.now() + ms;
    while (!fn()) {
        if (Date.now() > end)
            return false;
        await sleep(20);
    }
    return true;
}

export const tests = {
    'player lifecycle: closed, appears, changes, quits, comes back': async () => {
        const fake = new FakePlayer();
        const p = new MprisPlayer(NAME);
        let changes = 0;
        p.connect('changed', () => changes++);
        try {
            await sleep(100);
            assertEqual(p.status, 'closed', 'before the player runs');

            await fake.appear();
            assertTrue(await until(() => p.status === 'Paused'), `status after appear: ${p.status}`);
            assertEqual(p.meta['xesam:title'], 'Song');
            assertTrue(changes > 0, 'changed was emitted');

            fake.setStatus('Playing');
            assertTrue(await until(() => p.status === 'Playing'), `status after change: ${p.status}`);
            assertTrue(await until(() => p.position() >= 5000000), `position ${p.position()}`);

            assertTrue(await p.call('Next'), 'call resolves true');
            assertTrue(fake.calls.includes('Next'));

            fake.quit();
            assertTrue(await until(() => p.status === 'closed'), `status after quit: ${p.status}`);
            assertEqual(p.meta['xesam:title'], undefined);

            fake.setStatus('Paused');
            await fake.appear();
            assertTrue(await until(() => p.status === 'Paused'), `status after restart: ${p.status}`);
        } finally {
            p.destroy();
            fake.destroy();
        }
    },
    'calls on a closed player resolve false': async () => {
        const p = new MprisPlayer('org.mpris.MediaPlayer2.nobody');
        try {
            assertEqual(await p.call('Next'), false);
        } finally {
            p.destroy();
        }
    },
    'no signals after destroy': async () => {
        const fake = new FakePlayer();
        const p = new MprisPlayer(NAME);
        let changes = 0;
        p.connect('changed', () => changes++);
        p.destroy();
        await fake.appear();
        await sleep(200);
        fake.destroy();
        assertEqual(changes, 0);
    },
};
