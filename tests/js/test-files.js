import GLib from 'gi://GLib';
import {assertEqual, assertTrue} from './assert.js';
import {loadText, listDir} from '../../extension/lib/files.js';

const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);

export const tests = {
    'loadText reads a file': async () =>
        assertTrue((await loadText(`${here}/fixtures/meminfo.txt`)).startsWith('MemTotal:')),
    'loadText of a missing file is null': async () => assertEqual(await loadText(`${here}/nope.txt`), null),
    'listDir lists sorted names': async () => {
        const names = await listDir(`${here}/fixtures`);
        assertTrue(names.includes('stat-a.txt') && names.indexOf('meminfo.txt') < names.indexOf('stat-a.txt'));
    },
    'listDir of a missing dir is empty': async () => assertEqual((await listDir(`${here}/nope`)).length, 0),
};
