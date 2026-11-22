import * as fs from 'fs';
import * as path from 'path';

/**
 * Chromium left behind by an earlier client of the same session.
 *
 * When a session is restarted while the page is stuck (no internet, frozen
 * WhatsApp Web), `client.destroy()` can return or throw without the browser
 * exiting. The old Chromium keeps `SingletonLock` on the profile, and every
 * later start fails ("profile in use"), leaving the session in `failed`
 * until someone kills it by hand. Seen on 20/11 and 21/11/2026.
 *
 * Before starting a client we know no other client of this session is
 * running in this process, so any Chromium on the profile is stale.
 */

const SINGLETON_FILES = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'];

/** Profile folder LocalAuth uses for a session. */
export function sessionProfileDir(dataPath: string, sessionId: string): string {
  return path.join(path.resolve(dataPath), `session-${sessionId}`);
}

/** Pids whose command line opens this profile (`--user-data-dir=<dir>`). */
export function pidsUsingProfile(
  processes: Array<{ pid: number; args: string[] }>,
  profileDir: string,
  selfPid = process.pid,
): number[] {
  const wanted = path.resolve(profileDir);
  return processes
    .filter(p => p.pid !== selfPid)
    .filter(p =>
      p.args.some(a => a.startsWith('--user-data-dir=') && path.resolve(a.slice('--user-data-dir='.length)) === wanted),
    )
    .map(p => p.pid);
}

/** Running processes from /proc (Linux, as in the container). Empty elsewhere. */
export function readProcesses(procDir = '/proc'): Array<{ pid: number; args: string[] }> {
  let entries: string[];
  try {
    entries = fs.readdirSync(procDir);
  } catch {
    return [];
  }
  const out: Array<{ pid: number; args: string[] }> = [];
  for (const name of entries) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const raw = fs.readFileSync(path.join(procDir, name, 'cmdline'), 'utf8');
      if (raw) out.push({ pid: Number(name), args: raw.split('\0').filter(Boolean) });
    } catch {
      // process ended while reading
    }
  }
  return out;
}

export interface ReleaseResult {
  killed: number;
  removed: number;
}

/** Kills stale Chromium on the profile and removes its lock files. */
export async function releaseStaleProfile(
  profileDir: string,
  deps: {
    processes?: () => Array<{ pid: number; args: string[] }>;
    kill?: (pid: number) => void;
    wait?: (ms: number) => Promise<void>;
  } = {},
): Promise<ReleaseResult> {
  const list = deps.processes ?? (() => readProcesses());
  const kill = deps.kill ?? ((pid: number) => process.kill(pid, 'SIGKILL'));
  const wait = deps.wait ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));

  let killed = 0;
  for (const pid of pidsUsingProfile(list(), profileDir)) {
    try {
      kill(pid);
      killed++;
    } catch {
      // already gone
    }
  }
  if (killed > 0) await wait(500);

  let removed = 0;
  for (const name of SINGLETON_FILES) {
    const file = path.join(profileDir, name);
    try {
      fs.lstatSync(file); // these are symlinks, often dangling
      fs.unlinkSync(file);
      removed++;
    } catch {
      // not there
    }
  }
  return { killed, removed };
}
