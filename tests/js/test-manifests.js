// Every bundled widget's manifest must be valid and its id must match its folder.
import GLib from 'gi://GLib';
import {assertTrue} from './assert.js';
import {validateManifest} from '../../extension/lib/manifest.js';
import {listDir, loadText} from '../../extension/lib/files.js';

const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const root = `${here}/../../extension/widgets`;

export const tests = {
    'bundled widget manifests are valid': async () => {
        const names = await listDir(root);
        assertTrue(names.length > 0, 'no widgets found');
        for (const name of names) {
            const text = await loadText(`${root}/${name}/manifest.json`);
            assertTrue(text !== null, `${name}: manifest.json missing`);
            const m = JSON.parse(text);
            const {ok, errors} = validateManifest(m);
            assertTrue(ok, `${name}: ${errors.join('; ')}`);
            assertTrue(m.id === name, `${name}: id ${m.id} does not match folder`);
        }
    },
    'template manifest is valid': async () => {
        const text = await loadText(`${here}/../../templates/widget/manifest.json`);
        assertTrue(text !== null, 'templates/widget/manifest.json missing');
        const {ok, errors} = validateManifest(JSON.parse(text));
        assertTrue(ok, errors.join('; '));
    },
};
