# Performance-mode Pop-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show GNOME's own OSD at the bottom centre whenever the laptop's performance mode changes, and keep GNOME's Power Mode button in step after hotkey changes.

**Architecture:** Pure mapping/decision functions in `lib/power-mode-logic.js`; a `PowerModeWatcher` in `lib/power-mode.js` waits on the firmware `platform_profile` attribute with a POLLPRI fd watch (no busy polling), shows `Main.osdWindowManager.showAll(...)`, and sets power-profiles-daemon's `ActiveProfile` when it differs. Started/stopped by `extension.js` beside the wallpaper watcher, gated by a new setting.

**Tech Stack:** GJS 1.88 ESM (`gi://GLibUnix`, `gi://Gio`), GNOME Shell 50, power-profiles-daemon D-Bus (`org.freedesktop.UPower.PowerProfiles`), bash installer.

**Spec:** `docs/superpowers/specs/2026-12-08-power-mode-popup-design.md`

## Global Constraints

- GNOME 50 only; everything user-level; no root, never write to `/sys`.
- OSD: `Main.osdWindowManager.showAll(Gio.ThemedIcon, label, null, null)` — GNOME 50 places it bottom centre, 1.5 s.
- Labels: low-power → "Power Saver", quiet → "Quiet", balanced → "Balanced", performance → "Performance"; any other kernel name → words capitalised, dashes to spaces (e.g. `balanced-performance` → "Balanced Performance").
- Icons: power-saver-like (low-power, quiet, cool) → `power-profile-power-saver-symbolic`; balanced-like → `power-profile-balanced-symbolic`; performance-like (performance, balanced-performance, max-power) → `power-profile-performance-symbolic`; else balanced.
- PPD sync: low-power → power-saver, balanced → balanced, performance → performance; every other name → no sync. Set only when PPD's current profile differs. Never loop.
- No pop-up for the value read at start; one pop-up per real change.
- Setting `power-mode-popup` (b, default true); profile key `popup.power-mode` (true/false).
- No Claude co-author on commits.

## Review Focus

1. No `platform_profile` file (desktop PC) → watcher does nothing, no errors logged repeatedly. Test in Task 2.
2. PPD not running / proxy fails → pop-up still works, sync silently skipped. Test in Task 2.
3. Same value reported twice (event without change) → no second pop-up. Test in Task 2.
4. Change made by PPD itself (menu choice) → pop-up shows, no `ActiveProfile` write back. Test in Task 1 (`ppdProfileToSet`).
5. Setting turned off while running → watcher stops; on again → restarts. Test in Task 3.

---

### Task 1: Mapping and decisions

**Files:** Create `extension/lib/power-mode-logic.js`; Test `tests/js/test-power-mode.js`

**Interfaces — Produces:**
- `modeLabel(name: string) -> string`
- `modeIcon(name: string) -> string` (icon name)
- `ppdProfileFor(name: string) -> 'power-saver'|'balanced'|'performance'|null`
- `ppdProfileToSet(firmware: string, ppdActive: string|null) -> string|null` — the profile to write, or null when no write is needed (unmapped firmware, unknown PPD state, or already equal).

- [ ] **Step 1: Write the failing tests** (`export const tests = {...}` style, like `test-lrc.js`)
  - `modeLabel('low-power') === 'Power Saver'`, `'quiet' → 'Quiet'`, `'balanced' → 'Balanced'`, `'performance' → 'Performance'`, `'balanced-performance' → 'Balanced Performance'`, `'' → 'Unknown'`.
  - `modeIcon('quiet') === 'power-profile-power-saver-symbolic'`, `modeIcon('max-power') === 'power-profile-performance-symbolic'`, `modeIcon('custom') === 'power-profile-balanced-symbolic'`.
  - `ppdProfileFor('low-power') === 'power-saver'`, `ppdProfileFor('quiet') === null`.
  - `ppdProfileToSet('performance', 'power-saver') === 'performance'`; `ppdProfileToSet('performance', 'performance') === null`; `ppdProfileToSet('quiet', 'balanced') === null`; `ppdProfileToSet('balanced', null) === null`.
- [ ] **Step 2:** `GD_SKIP_SHELL=1 bash tests/run.sh` → FAIL (module missing).
- [ ] **Step 3:** Implement the four functions.
- [ ] **Step 4:** Same command → all pass.
- [ ] **Step 5:** Commit `feat: performance-mode names, icons and sync rules`.

### Task 2: The watcher

**Files:** Create `extension/lib/power-mode.js`; Modify `extension/extension.js`; Test `tests/shell/check-power-mode.js`

**Interfaces — Consumes:** Task 1. **Produces:** `class PowerModeWatcher { constructor(path = '/sys/firmware/acpi/platform_profile'); start(); stop(); _changed(value: string) }` — `_changed` is the single entry for a new value (the fd callback reads the file and calls it; tests call it directly).

- [ ] **Step 1: Write the failing in-shell check** `check-power-mode.js`:
  - watcher on a missing path: `start()` does not throw; `stop()` fine; `r.check('no platform_profile is harmless', ...)`.
  - real watcher (`new PowerModeWatcher()` on a temp file containing `balanced`): after `start()`, no OSD visible (`Main.osdWindowManager._osdWindows.some(w => w.visible) === false`).
  - `_changed('performance')` → an OSD window visible whose label text is `Performance` (walk `_osdWindows[i]` for an `St.Label`).
  - `_changed('performance')` again after the OSD hid (wait 2 s) → no OSD (no change).
  - With no PPD on the test bus, `_changed('balanced')` still shows `Balanced` (sync skipped quietly).
- [ ] **Step 2:** `bash tests/shell/run-check.sh tests/shell/check-power-mode.js` → FAIL (module missing).
- [ ] **Step 3: Implement.** Open the file with `Gio.File.read`, fd via `stream.get_fd()`, watch with `GLibUnix.fd_add_full(PRIORITY_DEFAULT, fd, PRI|ERR, cb)`; in `cb` seek 0, read, trim, `_changed(value)`. Keep the last value; on a real change show the OSD and, via an async `Gio.DBusProxy` (`DO_NOT_AUTO_START`, bus `org.freedesktop.UPower.PowerProfiles`, path `/org/freedesktop/UPower/PowerProfiles`), write `ActiveProfile` with `org.freedesktop.DBus.Properties.Set` when `ppdProfileToSet(...)` is non-null. Missing file → log once, do nothing. `stop()` removes the source, closes the stream, drops the proxy.
  - Wire into `extension.js`: start when `power-mode-popup` is true; follow `changed::power-mode-popup` (start/stop).
- [ ] **Step 4:** Check passes; full `bash tests/run.sh` green.
- [ ] **Step 5:** Commit `feat: pop-up when the performance mode changes`.

### Task 3: Setting, settings page, profile key, docs

**Files:** Modify `extension/schemas/org.gnome.shell.extensions.glassdesk.gschema.xml`, `extension/lib/prefs-page.js`, `installer/lib/profile.sh`, `installer/steps/95-widgets.sh` (or a new `installer/steps/90-popups.sh`), `profiles/default.conf`, `README.md`, `docs/writing-a-profile.md`; Tests `tests/prefs/test-prefs.js`, `tests/installer/run.sh`, `tests/shell/check-power-mode.js`

- [ ] **Step 1: Failing tests**
  - prefs: `'power mode pop-up switch writes the key'` — `find(page, Adw.SwitchRow, 'Performance mode pop-up').active = false` → `settings.get_boolean('power-mode-popup') === false`.
  - installer: `profile_turns_power_mode_popup_off` — profile `popup.power-mode=false` → `gs org.gnome.shell.extensions.glassdesk power-mode-popup` is `false`; after uninstall it is back.
  - shell: `'turning the setting off stops the watcher'` — set false → `_changed('performance')` shows nothing; set true → shows.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Schema key `power-mode-popup` (b, true, summary "Show a pop-up when the performance mode changes"); a `SwitchRow` "Performance mode pop-up" bound to it under "Show widgets"; profile key `popup.power-mode` applied with `state_set` into the extension schema dir; `default.conf` gets `popup.power-mode=true` with a comment; README "What you get" bullet; profile doc row.
- [ ] **Step 4:** Full suite green.
- [ ] **Step 5:** Commit `feat: setting, profile key and docs for the performance-mode pop-up`.

### Task 4: Live check on the owner's laptop

- [ ] Copy `extension/` into the installed extension, owner logs out/in.
- [ ] Owner presses Fn+F11 four times: each press shows the pop-up with the right name; the Power Mode button follows for Power Saver/Balanced/Performance. If the fd watch never fires on a real press, switch to the fallback: poll the file every 1 s with `Gio.File.load_contents_async` (record a ruling), and re-test.
