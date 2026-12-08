# Performance-mode pop-up — short design

**Why.** Many laptops switch performance mode from a hotkey (e.g. Fn+F11). The change happens in the firmware
(`platform_profile`), so nothing on screen says which mode you landed on, and GNOME's Quick Settings "Power Mode"
button keeps showing the old mode because power-profiles-daemon (PPD) does not follow firmware changes it didn't make.

**Goals**
- Each time the performance mode changes, show GNOME's own pop-up (the volume/brightness OSD) at the **bottom centre**,
  with an icon and the mode name, for 1.5 s.
- Keep GNOME's Power Mode button in step with the firmware after a hotkey change.
- Works on any laptop that exposes `platform_profile`; does nothing on machines without it.

**Non-goals.** Adding modes to GNOME's menu (switching modes directly needs root; GNOME has three slots). Fixing a
Power Mode button that GNOME hid after PPD started too late at boot (logging out and in restores it).

**Anti-goals.** Busy polling that costs battery; fighting PPD in a loop; overwriting a firmware mode PPD has no
name for (such as `quiet`).

**Approaches considered**
1. *Pop-up + keep the menu in step* — **chosen** (the owner uses the menu often).
2. Pop-up only — simpler, but the menu would often show the wrong mode.
3. A notification banner — appears at the top and lingers in the message list; not what was asked.

**Design**
- New `extension/lib/power-mode.js`, started and stopped by `extension.js` like the wallpaper watcher.
- Watches the firmware profile without busy polling (kernel change notification on the sysfs attribute; slow polling
  only as a fallback). The builder settles the exact mechanism from the research and a live hotkey test.
- On a change: `Main.osdWindowManager.showAll(icon, name)`. Names follow GNOME's wording where they overlap:
  low-power → "Power Saver", quiet → "Quiet", balanced → "Balanced", performance → "Performance" (other kernel
  names get a readable label). Also shown when the mode is chosen from the menu, as confirmation.
- Menu in step: after a firmware change, set PPD's ActiveProfile to the matching profile (low-power → power-saver,
  balanced → balanced, performance → performance) only when it differs. For `quiet` (no GNOME slot) leave PPD alone,
  so it isn't overwritten.
- New setting `power-mode-popup` (on by default), a switch on the settings page, and a profile key
  `popup.power-mode`.
- Tests: unit tests for names/mapping/sync decisions; an in-shell check that a simulated change shows the OSD.
