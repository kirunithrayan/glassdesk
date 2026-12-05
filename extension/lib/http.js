// HTTP helpers on Soup 3. Never block the shell; results are cached on disk when asked.
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {loadText, writeFile} from './files.js';

export const USER_AGENT = 'glassdesk/0.1 (+https://github.com/kirunithrayan/glassdesk)';

function fetchBytes(url, session, cancellable) {
    return new Promise((resolve, reject) => {
        const msg = Soup.Message.new('GET', url);
        if (!msg) {
            reject(new Error(`bad URL ${url}`));
            return;
        }
        session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            try {
                const bytes = s.send_and_read_finish(res);
                resolve({status: msg.get_status(), bytes: bytes.toArray()});
            } catch (e) {
                reject(e);
            }
        });
    });
}

// Resolves the parsed JSON, or null for 404. Rejects on other HTTP errors, bad JSON or no network.
// With cacheFile: a readable cache is returned without a request; a fetched non-null result is cached.
export async function getJson(url, {session, cacheFile = null, cancellable = null}) {
    if (cacheFile) {
        const cached = await loadText(cacheFile, cancellable);
        if (cached !== null) {
            try {
                return JSON.parse(cached);
            } catch {
                // corrupt cache: fetch again
            }
        }
    }
    const {status, bytes} = await fetchBytes(url, session, cancellable);
    if (status === Soup.Status.NOT_FOUND)
        return null;
    if (status !== Soup.Status.OK)
        throw new Error(`HTTP ${status} for ${url}`);
    const text = new TextDecoder().decode(bytes);
    const data = JSON.parse(text);
    if (cacheFile && data !== null)
        await writeFile(cacheFile, text);
    return data;
}

// Downloads url to path. Resolves true on success; on any failure nothing is written.
export async function download(url, path, {session, cancellable = null}) {
    try {
        const {status, bytes} = await fetchBytes(url, session, cancellable);
        if (status !== Soup.Status.OK)
            return false;
        return await writeFile(path, bytes, cancellable);
    } catch {
        return false;
    }
}
