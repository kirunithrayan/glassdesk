# Glassdesk

Glass widget cards for the GNOME desktop: system metrics, a Spotify player with synced lyrics, and any
shell command you like. The cards sit behind your windows and you can still click them. Glassdesk also
comes with a matching shell theme and an installer with profiles, so you can rebuild a whole desktop
with one command.

![Glassdesk on the desktop](docs/screenshot.png)

**Ubuntu 26.04 with GNOME 50 only** for now. Everything installs for your user only, never system-wide,
so Ubuntu updates keep working as usual.

## What you get

- **Metrics card**: battery, CPU (with temperature), memory, disk and Wi-Fi, plus an optional GPU row
  (Intel graphics: how busy it is and the chip temperature; turn on "GPU" in the card's settings). Rows for
  hardware you don't have are hidden.
- **Spotify card**: cover, controls, seek bar. Click empty space on the card to open time-synced lyrics
  (from [LRCLIB](https://lrclib.net)). It works with any MPRIS player, not just Spotify.
- **Command card**: runs any shell command on a timer and shows its output.
- **Performance mode pop-up**: a small pop-up at the bottom of the screen showing the new performance
  mode when it changes (for example with a laptop's performance-mode key). Turn it off in the settings.
- **Window buttons (optional)**: minimise, maximise and close drawn as soft grey round buttons with
  thin symbols, in GTK apps, GNOME-drawn title bars and Firefox. Set `desktop.window-buttons=claude`
  in your profile.
- **Glassdesk-Dark shell theme**: Ubuntu's dark theme with a transparent top bar. The overview shows a
  blurred copy of your wallpaper, made once each time the wallpaper changes, so opening and closing
  the overview stays smooth.
- **Installer with profiles**: theme, Blur My Shell, dock, wallpaper, GTK/icon/cursor themes and
  widgets, from one text file. Uninstall puts back the settings Glassdesk changed (unless you changed
  them yourself since) and removes its files.

## Install

```bash
git clone https://github.com/kirunithrayan/glassdesk.git
cd glassdesk
./installer/install.sh --dry-run    # see what it would change
./installer/install.sh
```

Then log out and back in. GNOME asks you to confirm each extension it downloads (User Themes and
Blur My Shell). To use your own profile, add `--profile path/to/profile.conf`. See
[docs/writing-a-profile.md](docs/writing-a-profile.md).

The default profile turns off Ubuntu's desktop icons: they sit in a window above the cards and would
catch every click meant for them. If you turn them back on, the cards still show but can't be clicked.

Change widgets in **Extensions → Glassdesk → Settings**: add cards, move them to a corner, or change
their options.

## Uninstall

```bash
./installer/uninstall.sh
```

This restores every setting the installer changed, except any you changed yourself since then, and
removes Glassdesk's files.

## Make your own widget

Each widget is one folder with a `manifest.json` and a `widget.js`. Copy `templates/widget`, then
follow [docs/writing-a-widget.md](docs/writing-a-widget.md).

## Development

```bash
bash tests/run.sh       # unit tests, settings window, installer, and checks inside a real headless GNOME Shell
bash tools/devkit.sh    # try your changes in a nested GNOME Shell window
bash tools/readme-screenshot.sh   # remake docs/screenshot.png (demo values, made-up song)
```

The in-shell checks run GNOME Shell headless, with a throwaway home folder, so they never touch your
desktop.

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
