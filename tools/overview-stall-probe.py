#!/usr/bin/env python3
"""Measures how long GNOME Shell freezes while the overview opens and closes.

Usage: overview-stall-probe.py [--rounds N]            measure (prints JSON)
       overview-stall-probe.py --compare ON.json OFF.json [--margin MS]
                                                     exit 0 if ON is within MS of OFF

A helper thread asks the shell a trivial D-Bus question (its version) every 4 ms. The shell answers on
its main thread, so the slowest answer during a phase is the longest freeze in that phase. The probe
opens the overview, waits, closes it, waits, N times. Exits 3 if the screen is locked (results would be
meaningless), 2 if the shell cannot be reached.
"""
import argparse
import json
import statistics
import sys
import threading
import time

PHASE_S = 1.5
PING_S = 0.004


def worst_in_window(samples, start, end):
    """Largest latency (ms) among samples [(t_sent, latency_s)] sent in [start, end)."""
    vals = [lat for t, lat in samples if start <= t < end]
    return round(max(vals) * 1000, 2) if vals else 0.0


def summarize(open_ms, close_ms):
    return {
        'open_median_ms': round(statistics.median(open_ms), 2) if open_ms else 0.0,
        'close_median_ms': round(statistics.median(close_ms), 2) if close_ms else 0.0,
        'open': open_ms,
        'close': close_ms,
    }


def verdict(on, off, margin_ms):
    return all(on[k] <= off[k] + margin_ms for k in ('open_median_ms', 'close_median_ms'))


def measure(rounds):
    import gi
    gi.require_version('Gio', '2.0')
    from gi.repository import Gio, GLib

    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)

    def call(dest, path, iface, method, args, reply=None):
        return bus.call_sync(dest, path, iface, method, args, reply, Gio.DBusCallFlags.NONE, 5000, None)

    try:
        locked = call('org.gnome.ScreenSaver', '/org/gnome/ScreenSaver', 'org.gnome.ScreenSaver', 'GetActive',
                      None, GLib.VariantType('(b)')).unpack()[0]
    except GLib.Error:
        locked = False
    if locked:
        print('overview-stall-probe: the screen is locked; unlock it and try again', file=sys.stderr)
        sys.exit(3)

    def set_overview(active):
        call('org.gnome.Shell', '/org/gnome/Shell', 'org.freedesktop.DBus.Properties', 'Set',
             GLib.Variant('(ssv)', ('org.gnome.Shell', 'OverviewActive', GLib.Variant('b', active))))

    samples = []
    stop = threading.Event()

    def pinger():
        while not stop.is_set():
            t0 = time.monotonic()
            try:
                call('org.gnome.Shell', '/org/gnome/Shell', 'org.freedesktop.DBus.Properties', 'Get',
                     GLib.Variant('(ss)', ('org.gnome.Shell', 'ShellVersion')))
            except GLib.Error:
                pass
            samples.append((t0, time.monotonic() - t0))
            time.sleep(PING_S)

    try:
        set_overview(False)
    except GLib.Error as e:
        print(f'overview-stall-probe: cannot reach GNOME Shell: {e.message}', file=sys.stderr)
        sys.exit(2)
    time.sleep(PHASE_S)
    thread = threading.Thread(target=pinger, daemon=True)
    thread.start()
    open_ms, close_ms = [], []
    try:
        for _ in range(rounds):
            t = time.monotonic()
            set_overview(True)
            time.sleep(PHASE_S)
            open_ms.append(worst_in_window(samples, t, t + PHASE_S))
            t = time.monotonic()
            set_overview(False)
            time.sleep(PHASE_S)
            close_ms.append(worst_in_window(samples, t, t + PHASE_S))
    finally:
        stop.set()
        thread.join()
        set_overview(False)
    return summarize(open_ms, close_ms)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--rounds', type=int, default=10)
    ap.add_argument('--compare', nargs=2, metavar=('ON', 'OFF'))
    ap.add_argument('--margin', type=float, default=3.0)
    args = ap.parse_args()
    if args.compare:
        on, off = (json.load(open(p)) for p in args.compare)
        ok = verdict(on, off, args.margin)
        print(f"widgets on:  open {on['open_median_ms']} ms, close {on['close_median_ms']} ms")
        print(f"widgets off: open {off['open_median_ms']} ms, close {off['close_median_ms']} ms")
        print(f"{'PASS' if ok else 'FAIL'} (allowed: {args.margin} ms more with widgets on)")
        sys.exit(0 if ok else 1)
    print(json.dumps(measure(max(1, args.rounds))))


if __name__ == '__main__':
    main()
