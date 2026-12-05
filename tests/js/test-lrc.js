import {assertEqual, assertDeepEqual} from './assert.js';
import {parseLrc, cleanTitle, formatTime, lineIndexAt, bestLyrics, cachedLyricsUsable, LYRICS_CACHE_VERSION} from '../../extension/lib/lrc.js';

export const tests = {
    'exact match with only plain lyrics loses to a synced search result': () => {
        const exact = {id: 1, plainLyrics: 'a', syncedLyrics: null, duration: 244};
        const results = [{id: 2, plainLyrics: 'a', syncedLyrics: '[00:01.00]a', duration: 244}];
        assertEqual(bestLyrics(exact, results, 244).id, 2);
    },
    'exact match with synced lyrics wins': () => {
        const exact = {id: 1, syncedLyrics: '[00:01.00]a', duration: 244};
        assertEqual(bestLyrics(exact, [{id: 2, syncedLyrics: '[00:01.00]b'}], 244).id, 1);
    },
    'plain exact match is kept when nothing synced exists': () => {
        const exact = {id: 1, plainLyrics: 'a'};
        assertEqual(bestLyrics(exact, [{id: 2, plainLyrics: 'b'}], 244).id, 1);
        assertEqual(bestLyrics(exact, null, 244).id, 1);
    },
    'no exact match falls back to search, else null': () => {
        assertEqual(bestLyrics(null, [{id: 2, plainLyrics: 'b'}], 244).id, 2);
        assertEqual(bestLyrics(null, [], 244), null);
    },
    'old cached plain-only lyrics are fetched again; current ones are kept': () => {
        assertEqual(cachedLyricsUsable({synced: '', plain: 'a'}), false);
        assertEqual(cachedLyricsUsable({synced: '[00:01.00]a', plain: 'a'}), true);
        assertEqual(cachedLyricsUsable({v: LYRICS_CACHE_VERSION, synced: '', plain: 'a'}), true);
        assertEqual(cachedLyricsUsable(null), false);
    },
    'parses timestamps to µs and sorts': () => {
        const l = parseLrc('[00:02.50]b\n[00:01.00]a\n[01:00.00]');
        assertDeepEqual(l.map(x => x.t), [1000000, 2500000, 60000000]);
        assertEqual(l[2].text, '');
    },
    'ignores metadata and junk lines': () =>
        assertEqual(parseLrc('[ar:X]\nhello\n[00:01.00]a').length, 1),
    'cleanTitle strips remaster/feat suffixes': () =>
        assertEqual(cleanTitle('Song - 2011 Remaster'), 'Song'),
    'formatTime': () => assertEqual(formatTime(83500000), '1:23'),
    'lineIndexAt before first line is -1': () =>
        assertEqual(lineIndexAt(parseLrc('[00:05.00]a'), 1000000), -1),
    'lineIndexAt uses lead': () =>
        assertEqual(lineIndexAt(parseLrc('[00:01.00]a\n[00:02.00]b'), 1900000), 1),
};
