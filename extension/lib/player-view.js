// What the player card shows, as pure functions of the player state (no GNOME imports).
import {formatTime} from './lrc.js';

export const LYRIC_ROWS = 7;   // lines visible in the expanded card
export const LYRIC_BEFORE = 2; // of those, how many come before the current line
export const INSTRUMENTAL = '♪  ♪  ♪';

// status: 'closed' (player not running) or the MPRIS PlaybackStatus.
export function playerView(status, meta, positionUs, name = 'Spotify') {
    const closed = status === 'closed';
    const title = meta['xesam:title'] || '';
    const idle = closed || !title;
    const artists = meta['xesam:artist'];
    const length = meta['mpris:length'] || 0;
    const upper = name.toUpperCase();
    return {
        label: closed ? upper : `${upper} · ${String(status).toUpperCase()}`,
        title: idle ? 'Not playing' : title,
        artist: closed ? `Press ▶ to open ${name}`
            : idle ? 'Press ▶ to play'
                : Array.isArray(artists) ? artists.join(', ') : artists || '',
        playIcon: status === 'Playing' ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic',
        canSkip: !idle,
        left: idle ? '-:--' : formatTime(positionUs),
        right: idle ? '-:--' : formatTime(length),
        progress: !idle && length > 0 ? Math.min(1, Math.max(0, positionUs / length)) : 0,
    };
}

// Which lyric lines to show around the current index (-1 = before the first line).
export function lyricWindow(lines, idx, rows = LYRIC_ROWS, before = LYRIC_BEFORE) {
    const start = Math.max(0, Math.min(idx - before, lines.length - rows));
    return {
        start,
        texts: lines.slice(start, start + rows).map(l => l.text || INSTRUMENTAL),
        current: idx >= 0 ? idx - start : -1,
    };
}

// Status line under the lyrics: paused, or a countdown through an instrumental break.
export function lyricHint(status, lines, idx, posUs) {
    if (status === 'Paused')
        return '❚❚  Paused';
    const next = lines[idx + 1];
    const inBreak = idx < 0 || !lines[idx].text;
    if (inBreak && next)
        return `next line in ${formatTime(Math.max(0, next.t - posUs))}`;
    return '';
}
