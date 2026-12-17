// In-shell check for the metrics widget (plan Task 7): rows, values, hidden rows for missing sources.
import {findGpuIdleCounter} from '../../extension/lib/metrics-sources.js';
import {cards, extension, runChecks, screenshot, sleep, texts, waitFor} from './harness.js';

export const METRICS = {};

export async function run() {
    await runChecks(async r => {
        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        const settings = ext.stateObj.getSettings();
        settings.set_string('widgets', JSON.stringify([
            {id: 'm', widget: 'metrics', corner: 'top-left', options: {'show-gpu': true}},
            {id: 'nowifi', widget: 'metrics', corner: 'top-right', options: {interface: 'nonexistent0', 'disk-path': '/nonexistent'}},
        ]));
        const ready = await waitFor(() => cards().length === 2 && texts(cards()[0]).some(t => /%/.test(t)), 8000);
        r.check('two metrics cards with values', !!ready);
        await sleep(2500);
        const [m, nowifi] = cards().sort((a, b) => a.x - b.x);
        const t = texts(m);
        r.extra.texts = t;
        for (const label of ['CPU', 'MEMORY', 'DISK'])
            r.check(`${label} row shown`, t.includes(label), JSON.stringify(t));
        const hasGpu = (await findGpuIdleCounter('/')) !== null;
        r.check(hasGpu ? 'GPU row shown with show-gpu' : 'GPU row hidden without a supported GPU',
            t.includes('GPU') === hasGpu, JSON.stringify(t));
        if (hasGpu)
            r.check('GPU temperature is labelled as the chip\'s', t.some(s => /°C chip$/.test(s)), JSON.stringify(t));
        r.check('CPU value is a percent', t.some(s => /^\d{1,3}%/.test(s)), JSON.stringify(t));
        r.check('memory shows used / total', t.some(s => /iB$/.test(s)) && t.some(s => /^\/ .*iB$/.test(s)), JSON.stringify(t));
        const t2 = texts(nowifi);
        r.extra.texts2 = t2;
        r.check('unknown interface hides the WI-FI row', !t2.includes('WI-FI'), JSON.stringify(t2));
        r.check('GPU row is off by default', !t2.includes('GPU'), JSON.stringify(t2));
        r.check('missing disk path hides the DISK row', !t2.includes('DISK'), JSON.stringify(t2));
        r.check('no "Widget error"', ![...t, ...t2].includes('Widget error'));
        await screenshot('metrics');
    });
}
