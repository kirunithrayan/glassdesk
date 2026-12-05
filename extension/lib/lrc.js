// Lyrics helpers: LRC parsing, title cleanup, time formatting. Pure functions, no GNOME imports.

// Parse LRC text ("[mm:ss.xx] words") into [{t: microseconds, text}] sorted by time.
export function parseLrc(lrc) {
    const lines = [];
    for (const raw of (lrc || '').split('\n')) {
        const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        if (!stamps.length)
            continue;
        const text = raw.replace(/\[[^\]]*\]/g, '').trim();
        for (const m of stamps)
            lines.push({t: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1e6), text});
    }
    return lines.sort((a, b) => a.t - b.t);
}

// "Song - Remastered 2011 (Live)" -> "Song", for a looser lyrics search.
export function cleanTitle(title) {
    return title.replace(/\s+-\s+.*$/, '').replace(/\s*[([].*?[)\]]/g, '').trim() || title;
}

// Microseconds -> "m:ss".
export function formatTime(us) {
    const s = Math.max(0, Math.floor((us || 0) / 1e6));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Index of the line being sung at posUs (shown leadUs early), or -1 before the first line.
export function lineIndexAt(lines, posUs, leadUs = 150000) {
    let idx = -1;
    for (let i = 0; i < lines.length && lines[i].t <= posUs + leadUs; i++)
        idx = i;
    return idx;
}

// Best LRCLIB search result: synced with a duration within 4 s, then any synced, then plain.
export function pickLyrics(results, seconds) {
    if (!Array.isArray(results))
        return null;
    const close = r => !seconds || !r.duration || Math.abs(r.duration - seconds) <= 4;
    return results.find(r => r?.syncedLyrics && close(r)) ||
        results.find(r => r?.syncedLyrics) ||
        results.find(r => r?.plainLyrics) ||
        null;
}

// Picks between LRCLIB's exact /get match and its /search results. Time-synced lyrics beat plain ones,
// even from a different album's entry (the exact match is often a plain-only upload); among equals the
// exact match wins. Returns null when neither has lyrics.
export function bestLyrics(exact, results, seconds) {
    if (exact?.syncedLyrics)
        return exact;
    const found = pickLyrics(results, seconds);
    if (found?.syncedLyrics)
        return found;
    if (exact?.plainLyrics)
        return exact;
    return found;
}

// Cache records written before bestLyrics existed may hold plain lyrics although synced ones exist.
export const LYRICS_CACHE_VERSION = 2;
export function cachedLyricsUsable(data) {
    if (!data || typeof data !== 'object')
        return false;
    return data.v === LYRICS_CACHE_VERSION || (typeof data.synced === 'string' && data.synced.trim() !== '');
}

// Cached lyrics record {synced, plain} -> {state: 'ok'|'none', lines, synced}.
export function lyricsFromRecord(data) {
    const synced = parseLrc(typeof data?.synced === 'string' ? data.synced : '');
    if (synced.length)
        return {state: 'ok', lines: synced, synced: true};
    if (typeof data?.plain === 'string' && data.plain.trim()) {
        const lines = data.plain.split('\n').map(text => ({t: 0, text: text.trim()}));
        return {state: 'ok', lines, synced: false};
    }
    return {state: 'none', lines: [], synced: false};
}
