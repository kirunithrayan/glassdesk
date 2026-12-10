# Writing a profile

A profile is a text file of `key=value` lines. The installer always applies `profiles/default.conf`
first, then the profile you give it, so your profile only needs the keys you want different.

```bash
./installer/install.sh --profile ~/glassdesk-profile/profile.conf
./installer/install.sh --profile ~/glassdesk-profile/profile.conf --dry-run   # show, change nothing
```

Lines starting with `#` are comments. Unknown keys are reported and ignored. Paths are relative to the
profile file, and `~` means your home folder.

## Keeping your profile separate

Your own setup can live in a separate (even private) repository next to Glassdesk:

```
~/glassdesk/                  this repository (public)
~/glassdesk-profile/          your repository (private if you like)
    profile.conf
    widgets.json
    wallpaper.jpg
```

On a new computer, clone both and run the installer with `--profile`. Glassdesk updates never touch
your profile.

## Keys

### Shell theme and overview

| Key | Values | What it does |
|---|---|---|
| `theme.shell` | theme name | Shell theme selected in User Themes (default `Glassdesk-Dark`) |
| `overview.mode` | `pre-blurred`, `live-blur` | `pre-blurred` blurs the wallpaper once and follows wallpaper changes (smoothest); `live-blur` leaves it to Blur My Shell |

### Blur My Shell

| Key | Values | What it does |
|---|---|---|
| `blur.overview` | `true`/`false` | Live blur in the overview |
| `blur.dock` | `true`/`false` | Blur behind the dock |
| `blur.panel` | `true`/`false` | Blur behind the top bar |
| `blur.popups` | `true`/`false` | Blur behind menus |
| `blur.appfolders` | `true`/`false` | Blur behind open app folders |
| `blur.lockscreen` | `true`/`false` | Blur on the lock screen |
| `blur.power-saver-pause` | `true`/`false` | Pause blur in Power Saver mode |
| `blur.window-list` | `true`/`false` | Blur behind the window list |
| `blur.coverflow` | `true`/`false` | Blur behind the Coverflow Alt-Tab switcher |
| `blur.screenshot` | `true`/`false` | Blur behind the screenshot tool |

### Dock (Ubuntu Dock)

| Key | Values | What it does |
|---|---|---|
| `dock.position` | `LEFT`, `BOTTOM`, `RIGHT` | Where the dock sits |
| `dock.autohide` | `true`/`false` | Hide the dock when a window covers it |
| `dock.extend` | `true`/`false` | Stretch the dock to the full screen edge |
| `dock.icon-size` | number | Largest icon size in pixels |
| `dock.background` | colour, e.g. `#0d0e11` | Dock background colour |
| `dock.opacity` | `0.0` to `1.0` | Dock background opacity |

### Extensions and startup apps

| Key | Values | What it does |
|---|---|---|
| `extensions.install` | comma-separated UUIDs | Extra extensions to install from extensions.gnome.org (GNOME asks you to confirm each) |
| `extensions.disable` | comma-separated UUIDs | Extensions to turn off |
| `autostart.disable` | comma-separated `.desktop` names | Startup apps to stop (moved aside; uninstall puts them back) |

### Desktop

| Key | Values | What it does |
|---|---|---|
| `desktop.wallpaper` | image path | Wallpaper for light and dark style (copied into Glassdesk's data folder) |
| `desktop.color-scheme` | `default`, `prefer-dark`, `prefer-light` | Light or dark style |
| `desktop.accent-color` | `blue`, `teal`, `green`, `yellow`, `orange`, `red`, `pink`, `purple`, `slate` | Accent colour |
| `desktop.button-layout` | e.g. `appmenu:minimize,maximize,close` | Window title bar buttons |
| `desktop.icons` | `true`/`false` | Icons on the desktop (Desktop Icons extension). Leave `false` to click the cards: the icons' window sits above them |
| `desktop.window-buttons` | `claude` or `theme` | `claude`: minimise, maximise and close drawn like the Claude desktop app's (soft grey round buttons with thin symbols) in GTK 3 and GTK 4 apps, in apps whose title bar GNOME draws, and in Firefox. `theme` (or leaving it out) keeps your GTK theme's own buttons. Made for dark title bars. Open apps change when restarted; GNOME-drawn title bars after you log out and back in. Uninstall puts these files back as they were before the install, so edits you make to them afterwards are lost |
| `xwayland.scaling-factor` | number | Scale for older (X11) apps on HiDPI screens |
| `mutter.experimental-features` | comma-separated names, e.g. `scale-monitor-framebuffer` | Turns these on (others you have stay as they are) |

### GTK, icon and cursor themes

Each is downloaded with git and installed for your user only. Skipped if a theme with that name is
already installed.

| Key | What it does |
|---|---|
| `gtk.name`, `icons.name`, `cursor.name` | Theme name to select (the folder name it installs) |
| `gtk.git`, `icons.git`, `cursor.git` | Repository to clone |
| `gtk.ref`, `icons.ref`, `cursor.ref` | Tag or commit to check out, so every install is the same |
| `gtk.install`, `icons.install`, `cursor.install` | Command run inside the clone; it must install to your home folder |

### Widgets

| Key | What it does |
|---|---|
| `widgets.file` | A JSON list of widget cards (same format as the `widgets` setting). Used only if you don't already have your own widget list. |

Example `widgets.json`:

```json
[
  {"id": "metrics-1", "widget": "metrics", "corner": "top-left", "offsetX": 24, "offsetY": 64},
  {"id": "spotify-1", "widget": "spotify", "corner": "top-right", "options": {"expanded-width": 360}}
]
```

### Pop-ups

| Key | What it does |
|---|---|
| `popup.power-mode` | `true` or `false`: show a small pop-up with the new performance mode when it changes (for example with a laptop's performance-mode key). Default `true`. |

## Undoing it

`./installer/uninstall.sh` puts back every setting and file the installer changed, but **not** the
ones you changed yourself afterwards. Those it leaves alone and lists. A full copy of your settings
from before the first install stays in `~/.local/share/glassdesk/backups/original/dconf.ini`.
