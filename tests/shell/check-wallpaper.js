// In-shell check for the overview background following the wallpaper (plan Task 11).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {extension, runChecks, screenshot, sleep, waitFor} from './harness.js';

export const METRICS = {};

const home = GLib.get_home_dir();
const themeDir = `${home}/.themes/Glassdesk-Dark/gnome-shell`;
const blurFile = `${themeDir}/overview-blur.jpg`;

function solid(path, rgb) {
    const pb = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, 64, 36);
    pb.fill(rgb * 256 + 0xff);
    pb.savev(path, 'png', [], []);
    return GLib.filename_to_uri(path, null);
}

function mtime(path) {
    try {
        return Gio.File.new_for_path(path).query_info('time::modified', 0, null).get_modification_date_time().to_unix();
    } catch {
        return 0;
    }
}

async function overviewColor(name) {
    Main.overview.show();
    await waitFor(() => Main.overview.visible && !Main.overview.animationInProgress, 5000);
    await sleep(500);
    const file = await screenshot(name);
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 5000);
    const pb = GdkPixbuf.Pixbuf.new_from_file(file);
    const px = pb.get_pixels();
    const at = (x, y) => {
        const i = y * pb.rowstride + x * pb.n_channels;
        return [px[i], px[i + 1], px[i + 2]];
    };
    return at(20, Math.floor(pb.height / 2));
}

export async function run() {
    await runChecks(async r => {
        const ext = await extension();
        r.check('extension is active', !!ext);
        if (!ext)
            return;
        // Install the theme the way the installer does, then load it the way User Themes does.
        GLib.mkdir_with_parents(themeDir, 0o755);
        Gio.File.new_for_path(`${GLib.getenv('GD_REPO')}/theme/Glassdesk-Dark/gnome-shell/gnome-shell.css`)
            .copy(Gio.File.new_for_path(`${themeDir}/gnome-shell.css`), Gio.FileCopyFlags.OVERWRITE, null, null);
        Main.setThemeStylesheet(`${themeDir}/gnome-shell.css`);
        Main.loadTheme();

        const bg = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        const iface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        iface.set_string('color-scheme', 'default');
        bg.set_string('picture-uri', solid(`${home}/red.png`, 0xd02020));
        r.check('blurred image made from the wallpaper', await waitFor(() => mtime(blurFile) > 0, 15000));
        const red = await overviewColor('overview-red');
        r.extra.red = red;
        r.check('overview shows the red wallpaper', red[0] > 150 && red[2] < 90, JSON.stringify(red));

        const before = mtime(blurFile);
        await sleep(1100); // mtime has 1 s resolution
        bg.set_string('picture-uri', solid(`${home}/blue.png`, 0x2030d0));
        r.check('new wallpaper rebuilds the image', await waitFor(() => mtime(blurFile) > before, 15000));
        await sleep(500);
        const blue = await overviewColor('overview-blue');
        r.extra.blue = blue;
        r.check('overview follows to the blue wallpaper', blue[2] > 150 && blue[0] < 90, JSON.stringify(blue));

        iface.set_string('color-scheme', 'prefer-dark');
        bg.set_string('picture-uri-dark', solid(`${home}/green.png`, 0x20b040));
        const b2 = mtime(blurFile);
        await sleep(1100);
        r.check('dark style uses picture-uri-dark', await waitFor(() => mtime(blurFile) > b2, 15000));

        ext.stateObj.getSettings().set_boolean('follow-wallpaper', false);
        await sleep(300);
        const b3 = mtime(blurFile);
        await sleep(1100);
        bg.set_string('picture-uri-dark', solid(`${home}/red2.png`, 0xd02020));
        await sleep(3000);
        r.check('follow-wallpaper=false stops following', mtime(blurFile) === b3);
    });
}
