// getJson / download against a local Soup server (no internet needed).
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {assertEqual, assertDeepEqual, assertTrue} from './assert.js';
import {getJson, download} from '../../extension/lib/http.js';

let hits = 0;
const server = new Soup.Server();
const reply = (msg, status, body, type = 'application/json') => {
    msg.set_status(status, null);
    msg.set_response(type, Soup.MemoryUse.COPY, new TextEncoder().encode(body));
};
server.add_handler('/ok', (_s, msg) => {
    hits++;
    reply(msg, 200, '{"a":1}');
});
server.add_handler('/missing', (_s, msg) => reply(msg, 404, 'nope', 'text/plain'));
server.add_handler('/broken', (_s, msg) => reply(msg, 500, 'err', 'text/plain'));
server.add_handler('/garbage', (_s, msg) => reply(msg, 200, '{not json'));
server.add_handler('/image', (_s, msg) => reply(msg, 200, 'JPEGDATA', 'image/jpeg'));
server.listen_local(0, Soup.ServerListenOptions.IPV4_ONLY);
const base = server.get_uris()[0].to_string().replace(/\/$/, '');
const session = new Soup.Session({timeout: 5});
const tmp = GLib.dir_make_tmp('gd-http-XXXXXX');

async function rejects(p) {
    try {
        await p;
    } catch {
        return true;
    }
    return false;
}

export const tests = {
    'fetches JSON': async () => assertDeepEqual(await getJson(`${base}/ok`, {session}), {a: 1}),
    '404 is null': async () => assertEqual(await getJson(`${base}/missing`, {session}), null),
    'server error rejects': async () => assertTrue(await rejects(getJson(`${base}/broken`, {session}))),
    'bad JSON rejects': async () => assertTrue(await rejects(getJson(`${base}/garbage`, {session}))),
    'unreachable host rejects': async () => assertTrue(await rejects(getJson('http://127.0.0.1:9/x', {session}))),
    'cache is written then used': async () => {
        const cacheFile = `${tmp}/c.json`;
        hits = 0;
        assertDeepEqual(await getJson(`${base}/ok`, {session, cacheFile}), {a: 1});
        assertDeepEqual(await getJson(`${base}/ok`, {session, cacheFile}), {a: 1});
        assertEqual(hits, 1, 'second call should come from the cache');
    },
    'corrupt cache is ignored': async () => {
        const cacheFile = `${tmp}/bad.json`;
        GLib.file_set_contents(cacheFile, '{oops');
        assertDeepEqual(await getJson(`${base}/ok`, {session, cacheFile}), {a: 1});
    },
    'download writes the file': async () => {
        assertTrue(await download(`${base}/image`, `${tmp}/cover.jpg`, {session}));
        assertEqual(new TextDecoder().decode(GLib.file_get_contents(`${tmp}/cover.jpg`)[1]), 'JPEGDATA');
    },
    'failed download writes nothing': async () => {
        assertEqual(await download(`${base}/missing`, `${tmp}/none.jpg`, {session}), false);
        assertTrue(!GLib.file_test(`${tmp}/none.jpg`, GLib.FileTest.EXISTS));
    },
};
