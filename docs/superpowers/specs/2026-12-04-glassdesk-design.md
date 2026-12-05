# Glassdesk: a desktop widget tool for GNOME — design

Status: draft for approval · Date: 2026-12-04 · Owner: kirunithrayan

## 1. Intent

Glassdesk is the owner's own desktop widget tool for GNOME, in the spirit of Conky, built from the
customization done on their laptop on 2026-12-03 (Spotify glass card, metrics, monochrome shell theme,
transparent top bar, blurred overview, performance fixes).

Why it exists:

1. **Reproduce the setup on another laptop** (also Ubuntu 26.04, GNOME 50) with one install command.
2. **Have a tool of their own** instead of configuring someone else's program (Conky).
3. **A real project for their GitHub**, showing their work.

Success looks like: on a fresh Ubuntu 26.04 laptop, the owner clones the public repo and their private
profile repo, runs one command, logs out and in, and gets their desktop: widgets on the desktop, the theme,
the transparent bar and the blurred overview, with the overview animation fluid at the display's full refresh rate.

## 2. Goals, non-goals, anti-goals

Goals

- Desktop widgets drawn by a GNOME Shell extension, behind all windows, that take clicks, render sharp at
  fractional/2x scale and can talk to D-Bus services (MPRIS).
- **One file per widget**: adding a widget means adding one JavaScript file from a template (see §5.3 for
  the small manifest the settings window needs).
- A built-in **command widget**: shows the output of any shell command on an interval (no-code path).
- Starting widgets: **Metrics** and **Spotify (now playing, controls, synced lyrics, smooth expand)**,
  ported from the working code on the owner's laptop.
- A **settings window** (the extension's standard preferences window) to turn widgets on/off and edit their
  options.
- An **installer** that sets up everything outside the extension: shell theme, transparent top bar,
  blurred overview background from the user's own wallpaper, Blur My Shell, and settings.
- **Profiles**: generic defaults that suit any GNOME 50 machine, plus optional per-machine overrides.
- Room for **future customizations** (new widgets, new installer steps, new profile options) without
  restructuring.

Non-goals (for now)

- Distros other than Ubuntu, GNOME versions other than 50. When a new GNOME version ships, the project is
  updated for it then.
- A separate "control centre" app (a possible future addition).
- Publishing on extensions.gnome.org (possible later; nothing in the design should block it).
- Replacing GNOME settings that have nothing to do with the look (keyboard, apps, etc.).

Anti-goals (failure even if it works)

- **Anything that interferes with Ubuntu updates.** Everything is user-level (`~/.local`, `~/.themes`,
  `~/.config`, GSettings/dconf, user extensions). No files under `/usr` or `/etc` are written. The only
  system packages ever installed come from Ubuntu's own repositories via apt, and only after the user agrees.
- **Personal data or hardware details in the public repo** (names, home paths, the owner's laptop profile).
- **Shipping other people's assets** in the repo: the owner's wallpaper, third-party themes, icon/cursor
  themes or extensions. The installer fetches those from their official sources or generates them from the
  user's own files.
- A setup that makes the desktop stutter. Performance lessons from 2026-12-03 (§8) are part of the design,
  not optional.

## 3. Constraints and facts carried over from the laptop work

- GNOME 50 on Wayland; extensions are ES modules; extension code changes load only after logging out or in a
  nested `gnome-shell --devkit` session.
- Desktop-layer widgets must live in `Main.layoutManager._backgroundGroup` (above the wallpaper, below
  windows). Ordinary apps (Conky, GTK apps) cannot do this on GNOME Wayland — the reason this is an extension.
- Spotify is a snap; its AppArmor profile only answers MPRIS calls from unconfined processes. gnome-shell is
  unconfined, so MPRIS from the extension works. (Processes launched from some sandboxes do not.)
- Lyrics come from LRCLIB (`https://lrclib.net/api`), cached under `~/.cache/<project>/lyrics`. Lyric text is
  never logged or printed in tests (copyright).
- Measured on the development machine: a heavier third-party shell theme made each overview open/close
  freeze the shell about three times longer than Ubuntu's Yaru-dark. Live blur on moving actors (dock) and on the overview re-blurs every frame. Hence the theme is
  built on Yaru-dark and the overview uses a pre-blurred image.
- Third-party extensions the installer relies on: User Themes and Blur My Shell (installed from
  extensions.gnome.org through GNOME's own install-confirmation dialog). The top bar is made transparent by
  the Glassdesk theme's CSS, always (what the owner sees today), so the Transparent Top Bar extension is
  **not** a dependency; the installer disables it if present, since it fights the CSS.

## 4. Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **A. One GNOME Shell extension (widgets + settings window) + install script** | Widgets can sit on the desktop layer, take clicks, use MPRIS; proven by the existing Spotify card. Needs a logout to load code changes. | **Chosen** (owner handed the how to the designer). |
| B. Standalone Python/GTK app drawing widgets | GNOME Wayland gives normal apps no way to sit on the desktop layer behind windows — Conky's problem. | Ruled out. |
| C. Extension + separate control-centre app | Second program to build and maintain before the first exists. | Deferred; a future customization. |

Widget authoring model (decided with the owner): **one file per widget from a template**, plus a built-in
**command widget** for no-code needs. A Conky-style "building blocks" config language was rejected as the
main model because interactive widgets (Spotify) can't be expressed in it.

Profile storage (decided with the owner): **two repos** — the public tool repo holds the tool and a generic
`default` profile; a **separate private repo** holds the owner's laptop profile.

## 5. The design

### 5.1 Repositories

- **Public**: `kirunithrayan/glassdesk` — extension, widgets, theme, installer, `profiles/default`, docs.
  License: GPL-2.0-or-later (the norm for GNOME Shell extensions; compatible with extensions.gnome.org).
- **Private**: `kirunithrayan/glassdesk-profile` (name is the designer's call) — the owner's laptop
  profile only.
- Commits and PRs carry **no Claude co-author or "generated with" attribution** (owner's instruction).
- Creating the GitHub repos and pushing are done only after the owner says so at that moment.

### 5.2 Layout of the public repo (proposed)

```
glassdesk/
  extension/                      # the GNOME Shell extension (uuid glassdesk@kirunithrayan.github.io)
    metadata.json                 # shell-version ["50"]
    extension.js                  # widget host: loads widgets, places cards, owns timers
    prefs.js                      # settings window (Adwaita), driven by widget manifests
    lib/                          # shared helpers: card base class, placement, mpris, http, cache
    widgets/
      metrics/   widget.js  manifest.json
      spotify/   widget.js  manifest.json
      command/   widget.js  manifest.json
    schemas/                      # GSettings schema
    stylesheet.css                # glass card look shared by widgets
  theme/Glassdesk-Dark/gnome-shell/gnome-shell.css   # @imports system Yaru-dark + overrides
  installer/
    install.sh  uninstall.sh
    steps/      # one script per installer step (theme, overview-blur, extensions, settings, ...)
  profiles/default.conf
  templates/widget/ widget.js manifest.json          # starting point for a new widget
  docs/ (this design, "writing a widget", "writing a profile")
  README.md  LICENSE
```

### 5.3 Widget model

- A widget is a folder under `extension/widgets/<id>/` with:
  - `widget.js` — the code. Exports a default class extending the shared `Widget` base class with
    `build(card)`, `update()`, optional `onClick()`, and `destroy()`. It only draws its own content.
  - `manifest.json` — id, name, description, and its options (type, default, label). This exists because the
    settings window runs in a separate process that cannot load shell code; it is the only extra file.
- The **host** (extension.js) discovers widget folders, creates one glass card per enabled widget instance,
  and handles everything common: on/off, position (screen corner + offset, stacked with neighbours so cards
  never overlap), update interval/timers, theming, and cleanup on disable. Widgets never touch placement.
- Widget settings live in GSettings as one JSON value (list of instances with their options), so several
  instances of the same widget (e.g. two command widgets) are possible.
- **Command widget**: options are command, interval, label; runs the command asynchronously (never blocks
  the shell), shows trimmed stdout, shows a short error state if it fails or times out.
- **Spotify widget**: the existing Spotify Glass Card behaviour — cover, title/artist, prev/play/next,
  seek bar, click empty space to expand with time-synced lyrics (LRCLIB, cached), smooth expand/collapse
  animation, paused/countdown hints.
- **Metrics widget**: battery, CPU (usage + temperature), memory, disk, Wi-Fi — same items as the owner's
  Conky metrics, read from `/proc` and `/sys` asynchronously at a configurable interval.
- Adding a widget = copy `templates/widget/`, rename, edit, log out/in (or test in `gnome-shell --devkit`).

### 5.4 Theme

`Glassdesk-Dark` shell theme: `@import` of the system `Yaru-dark` stylesheet plus a small override file —
transparent top bar with soft text/icon shadow, `#overviewGroup` background image (`overview-blur.jpg`,
generated), near-black menus and quick settings. Importing from the system means Ubuntu updates keep the
base current. App (GTK) theme, icons and cursor are not part of the public project's defaults.

**Overview image follows the wallpaper.** The installer generates `overview-blur.jpg` once; after that the
extension watches the wallpaper settings (`picture-uri-dark` when the dark style is on, else
`picture-uri`) and regenerates the image when they change, by running a bundled helper
(`extension/tools/blur-wallpaper.py`, python3 + PIL) asynchronously, then reloading the theme. A failure
keeps the previous image.

### 5.5 Installer and profiles

- `./install.sh [--profile PATH] [--dry-run]`. Checks it is Ubuntu 26.04 / GNOME 50 and stops otherwise.
- First, a **backup**, made once, before Glassdesk is ever installed: full `dconf dump /` (kept for manual
  recovery) into `~/.local/share/glassdesk/backups/original/`. Every step also records each GSettings key it
  sets (with the value it had before Glassdesk first touched it) and each file it writes, in a state file.
  Re-running the installer never overwrites a key's recorded original value.
- `./uninstall.sh` reverts **only what Glassdesk wrote**: each recorded key back to its original value
  (unless the user changed it since), each written file removed or restored. Settings the user changed
  that Glassdesk never touched are left alone. Things Glassdesk retired on a machine (old extensions, Conky
  autostart) are not brought back automatically; uninstall prints how to re-enable them.
- Then runs the steps in order, each idempotent (safe to run twice): extension install + schema compile,
  third-party extensions (via GNOME's install dialog), theme install, overview blur image from the user's
  current wallpaper (python3 + PIL from Ubuntu's archive), widget defaults, settings.
- **Profile** = a plain `KEY=value` file read by the installer, applied on top of the built-in defaults.
  Keys cover what differed between "generic" and "owner's laptop", e.g. Blur My Shell components on/off,
  Blur My Shell power-saver behaviour, overview mode (`live-blur` or `pre-blurred`), dock look, gesture
  extension on/off, which widgets are enabled and their options, XWayland scaling. Unknown keys warn and
  are ignored. A profile can be in any folder, so the private repo just holds one file (and anything it
  needs, e.g. a wallpaper path).
- Profiles can also restore the **rest of a desktop**, so a private profile can rebuild a whole machine:
  - extra extensions to install from extensions.gnome.org and enable (by UUID), and extensions to disable;
  - app (GTK) theme, icon theme and cursor theme, each fetched from its official source (git URL + the
    project's own install command, run user-level into `~/.themes` / `~/.local/share/icons`), then selected;
  - window button layout, accent colour, light/dark style, and a wallpaper path (a local file the profile
    points to; wallpapers are never committed to the public repo).
  Fetched sources are pinned to a tag or commit in the profile so a rebuild gives the same result.
- `profiles/default.conf` in the public repo is safe for any machine: Yaru-dark based theme, pre-blurred
  overview, dock blur off, no hardware assumptions.

### 5.6 The owner's laptop

- The owner's private profile reproduces the current laptop state (see §8) and replaces today's ad-hoc
  setup: the Conky metrics and the earlier hand-made Spotify card extension and shell theme are retired in
  favour of Glassdesk's widgets and `Glassdesk-Dark`.
- Migration happens only after the tool works in a nested session, and the owner approves the switch.

### 5.7 Testing

- Widget logic that doesn't need the shell (LRC parsing, metric parsing, profile parsing, manifest
  validation) gets unit tests runnable with `gjs` (and the installer's parsing with a shell test).
- Shell behaviour is checked in a nested `gnome-shell --devkit` session; final check on the real session
  after a logout.
- Performance check: the repo ships the overview stall probe as `tools/overview-stall-probe.py` (rebuilt
  from the 2026-12-03 script: toggles the overview over D-Bus while timing `org.freedesktop.DBus.Properties.Get`
  calls to `org.gnome.Shell`, which the shell's main loop must answer; `Peer.Ping` is answered off the main
  thread and cannot see stalls). Run 10 open/close rounds with Glassdesk widgets on and again with them off,
  in the same session: **pass** if the median open and close stalls with widgets on are within 3 ms of
  widgets off. Run with the screen unlocked and the session idle-inhibited.

## 6. What the owner decided

- Build their own widget tool (not an installer for Conky), extensible for future customizations.
- One file per widget, plus a command widget.
- GNOME 50 / Ubuntu 26.04 only; update for future versions when they come.
- Project defaults are generic; the owner's laptop gets its own hardware-tuned profile.
- Owner's profile in a private repo; the tool and generic profile public.
- No Claude co-author/attribution on commits or PRs.
- The private profile restores **everything** on the owner's laptop: widgets, theme, blur and performance
  settings, plus app theme, icons, cursor and the extra extensions they use.

## 7. The designer's calls (owner may override)

- Name **Glassdesk**, UUID `glassdesk@kirunithrayan.github.io`.
- One extension + installer (approach A); settings in the standard extension preferences window.
- Widget = folder with `widget.js` + `manifest.json` (manifest needed by the settings window).
- Profile format `KEY=value`; backups and uninstall; GPL-2.0-or-later.
- Theme based on system Yaru-dark via `@import`.
- Uninstall reverts only the keys and files Glassdesk wrote, to their pre-Glassdesk values.
- Top bar transparency by theme CSS only; Transparent Top Bar extension dropped as a dependency.
- The overview blur image follows wallpaper changes automatically.
- Performance pass rule: widgets on vs off within 3 ms median stall, using the shipped probe.
- Personal and hardware details live only in the private repo's notes; public docs stay generic.

## 8. The owner's laptop state

The exact laptop state the private profile reproduces is kept **outside this repo**, in the private profile
repo's notes (`glassdesk-profile/notes/laptop-state.md`), because it describes the owner's hardware and
personal setup. This public document, and anything else committed to the public repo, contains no personal
paths, names or hardware details. The probe script and the profile format are generic.

## 9. Left to the builder

Internal module structure under `lib/`, exact GSettings keys, the profile key list (driven by §5.5/§8),
step script details, card stacking algorithm, error handling and logging style, test framework details.
