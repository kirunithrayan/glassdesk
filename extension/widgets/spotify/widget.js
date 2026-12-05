// Spotify widget: what the player is playing, with previous / play-pause / next and seek.
// Click empty space on the card to expand it and show time-synced lyrics from LRCLIB (lrclib.net),
// cached in ~/.cache/glassdesk/lyrics. Click empty space again to collapse it.
// Works with any MPRIS player through the `player` option (default: spotify).
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GioUnix from 'gi://GioUnix';
import Pango from 'gi://Pango';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import {Widget} from '../../lib/widget.js';
import {LYRICS_CACHE_VERSION, bestLyrics, cachedLyricsUsable, cleanTitle, formatTime, lineIndexAt, lyricsFromRecord}
    from '../../lib/lrc.js';
import {LYRIC_ROWS, lyricHint, lyricWindow, playerView} from '../../lib/player-view.js';
import {MprisPlayer} from '../../lib/mpris.js';
import {USER_AGENT, download, getJson} from '../../lib/http.js';
import {loadText, writeFile} from '../../lib/files.js';

const LRCLIB = 'https://lrclib.net/api';
const COLLAPSED_WIDTH = 220; // logical px, as in manifest.json
const EXPAND_MS = 360;       // expand/collapse animation length
const LYRIC_TICK_MS = 200;   // how often the highlighted line is updated

function ellipsized(styleClass) {
    const label = new St.Label({style_class: styleClass, x_expand: true});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function sha1(text) {
    return GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, text, -1);
}

export default class PlayerWidget extends Widget {
    build(box) {
        const player = this.options.player || 'spotify';
        this._name = player.charAt(0).toUpperCase() + player.slice(1);
        this._desktopIds = [`${player}_${player}.desktop`, `${player}.desktop`,
            ...player === 'spotify' ? ['com.spotify.Client.desktop'] : []];
        this._expanded = false;
        this._lyrics = {key: null, state: 'idle', lines: [], synced: false};
        this._lastLyricIndex = null;
        this._lyricTimerId = 0;
        this._coverUrl = undefined;

        const cache = GLib.build_filenamev([GLib.get_user_cache_dir(), 'glassdesk']);
        this._lyricsDir = GLib.build_filenamev([cache, 'lyrics']);
        this._coversDir = GLib.build_filenamev([cache, 'covers']);
        GLib.mkdir_with_parents(this._lyricsDir, 0o755);
        GLib.mkdir_with_parents(this._coversDir, 0o755);
        this._session = new Soup.Session({timeout: 10, user_agent: USER_AGENT});

        this.card.set_style(`width: ${COLLAPSED_WIDTH}px;`);
        this._buildUi(box);

        this._player = new MprisPlayer(`org.mpris.MediaPlayer2.${player}`);
        this._player.connect('changed', () => this._render());
        this._player.connect('position', () => this._renderPosition());
    }

    update() {
        this._render();
    }

    destroy() {
        this._stopLyricTimer();
        this._player?.destroy();
        this._player = null;
        this._session?.abort();
        this._session = null;
        this.card.remove_all_transitions();
        this._lyricsBox?.remove_all_transitions();
        this._lyricRowsBox?.remove_all_transitions();
        this._lyricRows = null;
        this._fill = null;
        this._cover = null;
    }

    // ---- UI -------------------------------------------------------------

    _buildUi(box) {
        // Cover + text
        const top = new St.BoxLayout({style_class: 'gd-sp-top'});
        this._cover = new St.Bin({style_class: 'gd-sp-cover'});
        this._coverNote = new St.Label({
            text: '♪', style_class: 'gd-sp-cover-note',
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
        });
        this._cover.set_child(this._coverNote);
        const info = new St.BoxLayout({style_class: 'gd-sp-info', orientation: Clutter.Orientation.VERTICAL,
            x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._label = ellipsized('gd-label');
        this._title = ellipsized('gd-sp-title');
        this._artist = ellipsized('gd-sp-artist');
        info.add_child(this._label);
        info.add_child(this._title);
        info.add_child(this._artist);
        top.add_child(this._cover);
        top.add_child(info);

        // Progress bar (click to seek)
        this._track = new St.Widget({style_class: 'gd-sp-track', reactive: true, x_expand: true,
            layout_manager: new Clutter.BinLayout()});
        const line = new St.Widget({style_class: 'gd-sp-track-line', x_expand: true,
            y_align: Clutter.ActorAlign.CENTER});
        // The fill sits in a box over the line, so it grows from the left edge.
        const fillRow = new St.BoxLayout({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._fill = new St.Widget({style_class: 'gd-sp-track-fill'});
        fillRow.add_child(this._fill);
        this._track.add_child(line);
        this._track.add_child(fillRow);
        this._track.connect('button-press-event', (actor, event) => this._seek(actor, event));
        this._track.connect('notify::width', () => this._renderProgress());

        // Times + controls
        const bottom = new St.BoxLayout({style_class: 'gd-sp-bottom'});
        this._timeLeft = new St.Label({style_class: 'gd-sp-time', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._timeRight = new St.Label({style_class: 'gd-sp-time', x_expand: true,
            x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER});
        const controls = new St.BoxLayout({style_class: 'gd-sp-controls', y_align: Clutter.ActorAlign.CENTER});
        this._prevBtn = this._button('media-skip-backward-symbolic', 'gd-sp-btn', () => this._player?.call('Previous'));
        this._playBtn = this._button('media-playback-start-symbolic', 'gd-sp-play', () => this._playPause());
        this._nextBtn = this._button('media-skip-forward-symbolic', 'gd-sp-btn', () => this._player?.call('Next'));
        controls.add_child(this._prevBtn);
        controls.add_child(this._playBtn);
        controls.add_child(this._nextBtn);
        bottom.add_child(this._timeLeft);
        bottom.add_child(controls);
        bottom.add_child(this._timeRight);

        // Lyrics (shown only when expanded)
        this._lyricsBox = new St.BoxLayout({style_class: 'gd-sp-lyrics',
            orientation: Clutter.Orientation.VERTICAL, x_expand: true, visible: false});
        this._lyricRowsBox = new St.BoxLayout({style_class: 'gd-sp-lyric-rows',
            orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._lyricRows = [];
        for (let i = 0; i < LYRIC_ROWS; i++) {
            const row = new St.Label({style_class: 'gd-sp-lyric', x_expand: true});
            row.clutter_text.line_wrap = true;
            row.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            row.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._lyricRowsBox.add_child(row);
            this._lyricRows.push(row);
        }
        // Small status line under the lyrics: "Paused", "next line in 0:08"
        this._lyricHint = new St.Label({style_class: 'gd-sp-lyric-hint', x_expand: true});
        this._lyricsBox.add_child(this._lyricRowsBox);
        this._lyricsBox.add_child(this._lyricHint);

        box.add_child(top);
        box.add_child(this._lyricsBox);
        box.add_child(this._track);
        box.add_child(bottom);
    }

    _button(iconName, styleClass, onClick) {
        const btn = new St.Button({
            style_class: styleClass, can_focus: false, reactive: true,
            child: new St.Icon({icon_name: iconName}),
        });
        btn.connect('clicked', onClick);
        return btn;
    }

    _isOver(actor, event) {
        const [sx, sy] = event.get_coords();
        const [ok, x, y] = actor.transform_stage_point(sx, sy);
        return ok && x >= 0 && y >= 0 && x <= actor.width && y <= actor.height;
    }

    // Clicking anywhere that isn't a button or the progress bar expands/collapses the card.
    onClick(event) {
        if (event.get_button() !== Clutter.BUTTON_PRIMARY)
            return false;
        const controls = [this._prevBtn, this._playBtn, this._nextBtn, this._track];
        if (controls.some(a => this._isOver(a, event)))
            return false;
        this.setExpanded(!this._expanded);
        return true;
    }

    // Expand/collapse with a smooth animation: the card's width eases between the two widths, and the
    // lyrics area grows from (or shrinks to) zero height while it fades. The host keeps the card pinned
    // to its corner while the width changes.
    setExpanded(expanded) {
        this._expanded = expanded;
        const card = this.card;
        const box = this._lyricsBox;
        const mode = Clutter.AnimationMode.EASE_OUT_CUBIC;

        // Start from wherever the card is now, even mid-animation
        const startWidth = card.width;
        const startHeight = box.visible ? box.height : 0;
        const startOpacity = box.visible ? box.opacity : 0;
        card.remove_all_transitions();
        box.remove_all_transitions();

        // Measure the target width with the new style applied, then animate to it
        card.set_width(-1);
        card.set_style(`width: ${expanded ? this.options['expanded-width'] : COLLAPSED_WIDTH}px;`);
        const [, targetWidth] = card.get_preferred_width(-1);
        card.set_width(startWidth);
        card.ease({width: targetWidth, duration: EXPAND_MS, mode, onComplete: () => card.set_width(-1)});

        box.clip_to_allocation = true;
        if (expanded) {
            this._lastLyricIndex = null;
            this._ensureLyrics();
            box.set_height(-1);
            box.visible = true;
            this._renderLyrics();
            const node = card.get_theme_node();
            const innerWidth = targetWidth - node.get_horizontal_padding() -
                node.get_border_width(St.Side.LEFT) - node.get_border_width(St.Side.RIGHT);
            const [, targetHeight] = box.get_preferred_height(innerWidth);
            box.set_height(startHeight);
            box.opacity = startOpacity;
            box.ease({height: targetHeight, duration: EXPAND_MS, mode,
                onComplete: () => {
                    box.set_height(-1);
                    box.clip_to_allocation = false;
                }});
            box.ease({opacity: 255, duration: EXPAND_MS - 80, delay: 80, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            this._startLyricTimer();
        } else {
            this._stopLyricTimer();
            box.set_height(startHeight);
            box.opacity = startOpacity;
            box.ease({height: 0, duration: EXPAND_MS, mode,
                onComplete: () => {
                    box.visible = false;
                    box.set_height(-1);
                    box.clip_to_allocation = false;
                }});
            box.ease({opacity: 0, duration: EXPAND_MS / 2, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    _startLyricTimer() {
        if (this._lyricTimerId)
            return;
        this._lyricTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LYRIC_TICK_MS, () => {
            this._renderLyrics();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopLyricTimer() {
        if (this._lyricTimerId)
            GLib.source_remove(this._lyricTimerId);
        this._lyricTimerId = 0;
    }

    _render() {
        if (!this._player || !this._lyricRows)
            return;
        const {status, meta} = this._player;
        const v = playerView(status, meta, this._player.position(), this._name);
        this._label.text = v.label;
        this._title.text = v.title;
        this._artist.text = v.artist;
        this._playBtn.child.icon_name = v.playIcon;
        this._prevBtn.reactive = this._nextBtn.reactive = v.canSkip;
        this._prevBtn.opacity = this._nextBtn.opacity = v.canSkip ? 255 : 90;
        this._timeLeft.text = v.left;
        this._timeRight.text = v.right;

        this._renderCover(v.canSkip ? meta['mpris:artUrl'] : null);
        this._renderProgress();
        if (this._expanded) {
            this._ensureLyrics();
            this._renderLyrics();
        }
    }

    // A fresh position arrived from the player (about once a second).
    _renderPosition() {
        if (!this._player || !this._lyricRows)
            return;
        if (this._player.meta['xesam:title'])
            this._timeLeft.text = formatTime(this._player.position());
        this._renderProgress();
    }

    _renderProgress() {
        if (!this._fill || !this._player)
            return;
        const v = playerView(this._player.status, this._player.meta, this._player.position(), this._name);
        this._fill.visible = v.progress > 0;
        this._fill.set_width(Math.max(3, Math.round(this._track.width * v.progress)));
        if (this._player.status === 'Playing')
            this._fill.remove_style_class_name('paused');
        else
            this._fill.add_style_class_name('paused');
    }

    // ---- Lyrics ---------------------------------------------------------

    _songKey() {
        const m = this._player?.meta ?? {};
        if (!m['xesam:title'])
            return null;
        return m['mpris:trackid'] || `${m['xesam:title']}|${(m['xesam:artist'] || []).join(',')}`;
    }

    _ensureLyrics() {
        if (!this.options.lyrics) {
            this._lyrics = {key: null, state: 'off', lines: [], synced: false};
            return;
        }
        const key = this._songKey();
        if (!key) {
            this._lyrics = {key: null, state: 'idle', lines: [], synced: false};
            return;
        }
        if (key === this._lyrics.key)
            return;
        this._lyrics = {key, state: 'loading', lines: [], synced: false};
        this._lastLyricIndex = null;
        this._loadLyrics(key, {...this._player.meta});
    }

    async _loadLyrics(key, meta) {
        const cachePath = GLib.build_filenamev([this._lyricsDir, `${sha1(key)}.json`]);
        let data = null;
        const cached = await loadText(cachePath);
        if (cached !== null) {
            try {
                data = JSON.parse(cached);
            } catch {
                data = null; // corrupt cache: fetch again
            }
            if (!cachedLyricsUsable(data))
                data = null; // written by an older version that could miss synced lyrics: fetch again
        }
        if (!data) {
            try {
                const rec = await this._fetchLyrics(meta);
                data = {v: LYRICS_CACHE_VERSION, synced: rec?.syncedLyrics || '', plain: rec?.plainLyrics || ''};
                if (rec)
                    await writeFile(cachePath, JSON.stringify(data));
            } catch {
                if (this._lyrics.key === key) {
                    this._lyrics.state = 'error';
                    this._lastLyricIndex = null;
                    this._renderLyrics();
                }
                return;
            }
        }
        if (this._lyrics.key !== key || !this._lyricRows)
            return; // the song changed meanwhile, or the widget is gone
        this._lyrics = {key, ...lyricsFromRecord(data)};
        this._lastLyricIndex = null;
        this._renderLyrics();
    }

    // Exact match on title/artist/album/length first; unless it has time-synced lyrics, also a looser
    // search, since another upload of the same song often does.
    async _fetchLyrics(meta) {
        const title = meta['xesam:title'];
        const artist = (meta['xesam:artist'] || [])[0] || '';
        const seconds = Math.round((meta['mpris:length'] || 0) / 1e6);
        const q = obj => Object.entries(obj).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
        const session = this._session;
        if (!session)
            throw new Error('widget destroyed');

        const exact = await getJson(`${LRCLIB}/get?${q({
            track_name: title, artist_name: artist,
            album_name: meta['xesam:album'] || '', duration: String(seconds),
        })}`, {session});
        if (exact?.syncedLyrics)
            return exact;

        let results = null;
        try {
            results = await getJson(`${LRCLIB}/search?${q({
                track_name: cleanTitle(title), artist_name: artist,
            })}`, {session});
        } catch (e) {
            if (!exact?.plainLyrics)
                throw e; // nothing to show without the search
        }
        return bestLyrics(exact, results, seconds);
    }

    _renderLyrics() {
        if (!this._expanded || !this._lyricRows || !this._player)
            return;
        const {state, lines, synced} = this._lyrics;
        const {status, meta} = this._player;
        const setRows = (texts, current = -1) => {
            this._lyricRows.forEach((row, i) => {
                const text = texts[i];
                row.visible = text !== undefined;
                row.text = text ?? '';
                row.remove_style_class_name('gd-sp-lyric-current');
                row.remove_style_class_name('gd-sp-lyric-past');
                row.remove_style_class_name('gd-sp-lyric-note');
                if (i === current)
                    row.add_style_class_name('gd-sp-lyric-current');
                else if (current >= 0 && i < current)
                    row.add_style_class_name('gd-sp-lyric-past');
            });
        };
        const note = text => {
            setRows([text]);
            this._lyricRows[0].add_style_class_name('gd-sp-lyric-note');
            this._lyricHint.visible = false;
        };

        if (status === 'closed' || !meta['xesam:title'])
            return note('Play a song to see lyrics');
        if (state === 'off')
            return note('Lyrics are turned off');
        if (state === 'loading')
            return note('Finding lyrics…');
        if (state === 'error')
            return note('Couldn’t load lyrics (no connection?)');
        if (state === 'none' || !lines.length)
            return note('No lyrics found for this song');

        if (!synced) {
            setRows(lines.slice(0, LYRIC_ROWS).map(l => l.text || '♪  ♪  ♪'));
            this._lyricHint.text = 'These lyrics aren’t time-synced';
            this._lyricHint.visible = true;
            return;
        }

        const pos = this._player.position();
        const idx = lineIndexAt(lines, pos);
        this._lyricHint.text = lyricHint(status, lines, idx, pos);
        this._lyricHint.visible = this._lyricHint.text !== '';

        if (idx === this._lastLyricIndex)
            return;
        const moved = this._lastLyricIndex !== null;
        this._lastLyricIndex = idx;
        const w = lyricWindow(lines, idx);
        setRows(w.texts, w.current);

        // Slide the lines up into place so each change is visible
        if (moved) {
            this._lyricRowsBox.remove_all_transitions();
            this._lyricRowsBox.translation_y = 16;
            this._lyricRowsBox.opacity = 120;
            this._lyricRowsBox.ease({translation_y: 0, opacity: 255, duration: 280,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
    }

    // ---- Album cover ----------------------------------------------------

    async _renderCover(url) {
        if (url === this._coverUrl)
            return;
        this._coverUrl = url;
        if (!url || !(url.startsWith('file://') || url.startsWith('https://'))) {
            this._showCover(null);
            return;
        }
        if (url.startsWith('file://')) {
            this._showCover(GLib.filename_from_uri(url)[0]);
            return;
        }
        const path = GLib.build_filenamev([this._coversDir, `${sha1(url)}.jpg`]);
        if (!GLib.file_test(path, GLib.FileTest.EXISTS)) {
            const session = this._session;
            if (!session || !await download(url, path, {session}))
                return; // keep the placeholder
        }
        if (this._coverUrl === url)
            this._showCover(path);
    }

    _showCover(path) {
        if (!this._cover)
            return;
        if (path) {
            this._cover.set_style(`background-image: url("${GLib.filename_to_uri(path, null)}");`);
            this._coverNote.visible = false;
        } else {
            this._cover.set_style(null);
            this._coverNote.visible = true;
        }
    }

    // ---- Controls -------------------------------------------------------

    _playPause() {
        if (!this._player)
            return;
        if (this._player.status === 'closed') {
            for (const id of this._desktopIds) {
                const app = GioUnix.DesktopAppInfo.new(id);
                if (app) {
                    app.launch([], null);
                    return;
                }
            }
            return;
        }
        // Flip the icon right away; the player confirms through PropertiesChanged
        this._playBtn.child.icon_name = this._player.status === 'Playing'
            ? 'media-playback-start-symbolic' : 'media-playback-pause-symbolic';
        this._player.call('PlayPause');
    }

    _seek(actor, event) {
        const meta = this._player?.meta ?? {};
        const length = meta['mpris:length'] || 0;
        const trackId = meta['mpris:trackid'];
        if (!length || !trackId || !GLib.Variant.is_object_path(trackId))
            return Clutter.EVENT_PROPAGATE;
        const [x] = event.get_coords();
        const [ok, localX] = actor.transform_stage_point(x, 0);
        if (!ok || actor.width <= 0)
            return Clutter.EVENT_PROPAGATE;
        const frac = Math.min(1, Math.max(0, localX / actor.width));
        const pos = Math.floor(length * frac);
        this._player.setLocalPosition(pos);
        this._lastLyricIndex = null;
        this._renderPosition();
        this._renderLyrics();
        this._player.call('SetPosition', new GLib.Variant('(ox)', [trackId, pos]));
        return Clutter.EVENT_STOP;
    }
}
