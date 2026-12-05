// Runs a command without blocking the shell. Output is capped and the command is killed on timeout,
// so a command that hangs or floods its output cannot hurt the desktop.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export const MAX_STDOUT = 65536;
const MAX_STDERR = 4096;
const CHUNK = 8192;

// Reads a pipe until EOF, `cap` bytes, or cancellation. Resolves {bytes: Uint8Array, full: boolean}.
function readCapped(stream, cap, cancellable) {
    return new Promise(resolve => {
        const chunks = [];
        let size = 0;
        const done = full => {
            const bytes = new Uint8Array(size);
            let at = 0;
            for (const c of chunks) {
                bytes.set(c, at);
                at += c.length;
            }
            resolve({bytes, full});
        };
        const step = () => {
            stream.read_bytes_async(Math.min(CHUNK, cap - size), GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
                let b;
                try {
                    b = s.read_bytes_finish(res);
                } catch {
                    done(false);
                    return;
                }
                const n = b.get_size();
                if (n === 0) {
                    done(false);
                    return;
                }
                chunks.push(b.toArray());
                size += n;
                if (size >= cap)
                    done(true);
                else
                    step();
            });
        };
        step();
    });
}

// Sends SIGKILL to a whole process group, so pipelines and other children die with the command.
function killGroup(pid) {
    if (!pid)
        return;
    try {
        Gio.Subprocess.new(['kill', '-KILL', '--', `-${pid}`], Gio.SubprocessFlags.STDERR_SILENCE);
    } catch (e) {
        logError(e, 'glassdesk: could not stop a command');
    }
}

// Resolves {ok, stdout, error}. Never rejects. The command runs in its own process group (via setsid),
// and on timeout, output flood or cancellation the whole group is killed, not just the first process.
// `cancellable` (optional): cancelling it stops the command and resolves {ok: false, error: 'cancelled'}.
export function runCommand(argv, timeoutSec, cancellable = null) {
    return new Promise(resolve => {
        if (cancellable?.is_cancelled()) {
            resolve({ok: false, stdout: '', error: 'cancelled'});
            return;
        }
        let proc;
        try {
            proc = Gio.Subprocess.new(['setsid', ...argv],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        } catch (e) {
            resolve({ok: false, stdout: '', error: e.message});
            return;
        }
        const pid = Number(proc.get_identifier());
        const stop = () => {
            killGroup(pid);
            proc.force_exit();
        };

        const reads = new Gio.Cancellable();
        const decoder = new TextDecoder();
        let settled = false;
        let timer = 0;
        let cancelId = 0;
        const finish = (result, fromCancelHandler = false) => {
            if (settled)
                return;
            settled = true;
            if (timer)
                GLib.source_remove(timer);
            timer = 0;
            // Disconnecting from inside the cancel handler would deadlock; the settled guard covers it.
            if (cancelId && !fromCancelHandler)
                cancellable.disconnect(cancelId);
            cancelId = 0;
            reads.cancel();
            resolve(result);
        };

        if (cancellable) {
            cancelId = cancellable.connect(() => {
                stop();
                finish({ok: false, stdout: '', error: 'cancelled'}, true);
            });
        }

        timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, timeoutSec, () => {
            timer = 0;
            stop();
            finish({ok: false, stdout: '', error: 'timed out'});
            return GLib.SOURCE_REMOVE;
        });

        let flooded = false;
        const killIfFull = r => {
            if (r.full && !flooded) {
                flooded = true;
                stop();
            }
            return r;
        };
        Promise.all([
            readCapped(proc.get_stdout_pipe(), MAX_STDOUT, reads).then(killIfFull),
            readCapped(proc.get_stderr_pipe(), MAX_STDERR, reads).then(killIfFull),
        ]).then(([out, err]) => {
            if (settled)
                return;
            proc.wait_async(reads, (p, res) => {
                try {
                    p.wait_finish(res);
                } catch {
                    return; // stopped by the timeout or a cancel, which already resolved
                }
                const stdout = decoder.decode(out.bytes);
                if (flooded || (p.get_if_exited() && p.get_exit_status() === 0)) {
                    finish({ok: true, stdout, error: null});
                    return;
                }
                const stderr = decoder.decode(err.bytes).trim();
                const status = p.get_if_exited() ? `exit status ${p.get_exit_status()}` : 'killed';
                finish({ok: false, stdout, error: stderr || status});
            });
        });
    });
}
