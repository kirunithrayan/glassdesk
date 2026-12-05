#!/bin/bash
# Runs all Glassdesk tests: gjs unit tests, installer tests, python tests, in-shell checks.
set -u
cd "$(dirname "$0")/.."
status=0

echo "== gjs unit tests"
# A private session bus, so D-Bus tests never touch the desktop you are using.
GIO_USE_VFS=local dbus-run-session -- gjs -m tests/js/run.js 2> >(grep -v '^dbus-daemon\[' >&2) || status=1

if command -v gtk4-broadwayd >/dev/null; then
    echo "== settings page"
    bash tests/prefs/run.sh 2> >(grep -vE '^$|Gjs-WARNING|Falling back' >&2) || status=1
fi

if [ -f tests/installer/run.sh ]; then
    echo "== installer tests"
    bash tests/installer/run.sh || status=1
fi

if [ -d tests/py ]; then
    echo "== python tests"
    python3 -m unittest discover -s tests/py -t . || status=1
fi

# In-shell checks start a real headless GNOME Shell (about 15 s each). Skip with GD_SKIP_SHELL=1.
if [ "${GD_SKIP_SHELL:-0}" != 1 ] && command -v gnome-shell >/dev/null; then
    echo "== shell checks"
    for check in tests/shell/check-*.js; do
        bash tests/shell/run-check.sh "$check" || status=1
    done
fi

if [ $status = 0 ]; then echo "ALL TESTS PASSED"; else echo "SOME TESTS FAILED"; fi
exit $status
