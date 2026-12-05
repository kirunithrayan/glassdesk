// Runs every tests/js/test-*.js module. Each exports `tests`: an object of name -> function.
// Usage: gjs -m tests/js/run.js
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const dir = Gio.File.new_for_path(here);
const names = [];
const iter = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
for (let info = iter.next_file(null); info; info = iter.next_file(null)) {
    const name = info.get_name();
    if (name.startsWith('test-') && name.endsWith('.js'))
        names.push(name);
}
names.sort();

let failed = 0;
let passed = 0;
for (const name of names) {
    let module;
    try {
        module = await import(`file://${here}/${name}`);
    } catch (e) {
        failed++;
        print(`FAIL ${name}: could not load\n     ${e.message}`);
        continue;
    }
    for (const [testName, fn] of Object.entries(module.tests ?? {})) {
        try {
            await fn();
            passed++;
            print(`PASS ${name}: ${testName}`);
        } catch (e) {
            failed++;
            print(`FAIL ${name}: ${testName}\n     ${e.message}`);
        }
    }
}
print(`\n${passed} passed, ${failed} failed`);
System.exit(failed ? 1 : 0);
