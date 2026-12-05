import {assertEqual, assertDeepEqual, assertTrue} from './assert.js';
import {playerView, lyricWindow, lyricHint} from '../../extension/lib/player-view.js';
import {parseLrc, pickLyrics, lyricsFromRecord} from '../../extension/lib/lrc.js';

const song = parseLrc('[00:01.00]one\n[00:02.00]\n[00:10.00]three\n[00:11.00]four\n[00:12.00]five\n[00:13.00]six\n[00:14.00]seven\n[00:15.00]eight\n[00:16.00]nine');

export const tests = {
    'closed player': () => {
        const v = playerView('closed', {}, 0);
        assertEqual(v.title, 'Not playing');
        assertEqual(v.artist, 'Press ▶ to open Spotify');
        assertTrue(!v.canSkip);
    },
    'stopped with no title': () => assertEqual(playerView('Stopped', {}, 0).artist, 'Press ▶ to play'),
    'playing shows pause icon and joined artists': () => {
        const v = playerView('Playing', {'xesam:title': 'T', 'xesam:artist': ['A', 'B'], 'mpris:length': 200000000}, 61000000);
        assertEqual(v.playIcon, 'media-playback-pause-symbolic');
        assertEqual(v.artist, 'A, B');
        assertEqual(v.left, '1:01');
        assertEqual(v.right, '3:20');
    },
    'label shows status': () => assertEqual(playerView('Paused', {'xesam:title': 'T'}, 0).label, 'SPOTIFY · PAUSED'),
    'idle times are dashes': () => assertDeepEqual([playerView('closed', {}, 0).left, playerView('closed', {}, 0).right], ['-:--', '-:--']),
    'player name is used': () => {
        const v = playerView('closed', {}, 0, 'Rhythmbox');
        assertEqual(v.label, 'RHYTHMBOX');
        assertEqual(v.artist, 'Press ▶ to open Rhythmbox');
    },
    'progress fraction': () => assertEqual(playerView('Playing', {'xesam:title': 'T', 'mpris:length': 200}, 50).progress, 0.25),
    'lyric window keeps 2 lines before the current one': () => {
        const w = lyricWindow(song, 4);
        assertEqual(w.start, 2);
        assertEqual(w.current, 2);
        assertEqual(w.texts.length, 7);
    },
    'lyric window before the first line': () => assertDeepEqual([lyricWindow(song, -1).start, lyricWindow(song, -1).current], [0, -1]),
    'lyric window at the end stays full': () => assertEqual(lyricWindow(song, 8).start, 2),
    'empty lyric line shows the instrumental mark': () => assertEqual(lyricWindow(song, 1).texts[1], '♪  ♪  ♪'),
    'hint when paused': () => assertEqual(lyricHint('Paused', song, 3, 10500000), '❚❚  Paused'),
    'hint counts down through an instrumental break': () => assertEqual(lyricHint('Playing', song, 1, 2000000), 'next line in 0:08'),
    'no hint while singing': () => assertEqual(lyricHint('Playing', song, 2, 10100000), ''),
    'pickLyrics prefers synced with close duration': () => {
        const results = [{plainLyrics: 'p', duration: 200}, {syncedLyrics: 'far', duration: 100}, {syncedLyrics: 'near', duration: 202}];
        assertEqual(pickLyrics(results, 200).syncedLyrics, 'near');
    },
    'pickLyrics falls back to plain': () => assertEqual(pickLyrics([{plainLyrics: 'p'}], 200).plainLyrics, 'p'),
    'pickLyrics of nothing is null': () => assertEqual(pickLyrics(null, 200), null),
    'record with synced lyrics': () => {
        const r = lyricsFromRecord({synced: '[00:01.00]a', plain: 'a'});
        assertDeepEqual([r.state, r.synced, r.lines.length], ['ok', true, 1]);
    },
    'record with plain lyrics only': () => {
        const r = lyricsFromRecord({synced: '', plain: 'a\nb'});
        assertDeepEqual([r.state, r.synced, r.lines.length], ['ok', false, 2]);
    },
    'empty record is none': () => assertEqual(lyricsFromRecord({synced: '', plain: ''}).state, 'none'),
    'corrupt record is none': () => assertEqual(lyricsFromRecord(null).state, 'none'),
};
