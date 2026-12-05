# Writing a widget

A widget is one folder in `extension/widgets/`, holding two files:

- `manifest.json`: its name, where it goes, and the options people can change in the settings window.
- `widget.js`: the code that draws the card.

## 1. Copy the template

```bash
cp -r templates/widget extension/widgets/weather
```

Then open `extension/widgets/weather/manifest.json` and set `"id"` to the folder name (`"weather"`). The id
must match the folder name, or Glassdesk skips the widget and says so in the log.

## 2. Describe it in manifest.json

```json
{
  "id": "weather",
  "name": "Weather",
  "description": "Shown under the name in the settings window.",
  "defaultCorner": "top-left",
  "width": 220,
  "options": [
    { "key": "city", "type": "string", "default": "London", "label": "City" },
    { "key": "interval", "type": "int", "default": 600, "min": 60, "max": 3600, "label": "Update every (seconds)" },
    { "key": "celsius", "type": "bool", "default": true, "label": "Celsius" },
    { "key": "style", "type": "choice", "default": "short", "choices": ["short", "long"], "label": "Style" }
  ]
}
```

| Field | Meaning |
|---|---|
| `defaultCorner` | `top-left`, `top-right`, `bottom-left` or `bottom-right` |
| `width` | card width in pixels (the card grows taller as needed) |
| option `type` | `int` (with `min`/`max`), `string`, `bool`, or `choice` (with `choices`) |

The settings window builds its rows from these options, so you write no settings code. A wrong value
in someone's settings falls back to your `default`, and an `int` is kept between `min` and `max`.

## 3. Write widget.js

Your class extends `Widget` and has four parts:

| Part | When it runs |
|---|---|
| `get interval()` | Seconds between updates. `0` means update once. |
| `build(box)` | Once. Create your labels in `box`, the glass card. |
| `update()` | After `build`, then every `interval` seconds. It may be `async`. |
| `destroy()` | When the card goes away. Stop what you started. |

`onClick(event)` is optional: return `true` if you used the click. `this.options` holds the option values.

## Rules

- **Never block the shell.** No `GLib.file_get_contents`, no `spawn_sync`. Use the helpers instead:
  `loadText(path)` and `listDir(path)` in `lib/files.js`, and `runCommand(argv, timeoutSeconds)` in
  `lib/proc.js`. A command that hangs is stopped at its timeout, and its output is capped.
- **Clean up in `destroy()`.** Remove your own timers (`GLib.source_remove`) and disconnect your signals.
- **Don't worry about crashes taking others down.** If your widget throws, its card shows "Widget error",
  the error is logged with the card's id, and the other cards keep running.
- **Keep it light.** The cards sit on the desktop all day. `tools/perf-check.sh` measures whether
  the widgets slow down opening and closing the overview.

## 4. Try it

```bash
bash tools/devkit.sh
```

This opens a nested GNOME Shell in a window, with your copy of Glassdesk and a throwaway settings
profile, so your real desktop is not touched. Add your widget with the command the script prints, or
open the settings window inside it.

Shell errors from your widget appear in that terminal. On the real desktop, use
`journalctl --user -b -g glassdesk`.

## 5. Test it

`bash tests/run.sh` runs every test. Pure logic (parsing, formatting) is easiest to test with a small
`tests/js/test-<name>.js`, like the existing ones. For a check inside a real headless shell, copy
`tests/shell/check-command.js`.
