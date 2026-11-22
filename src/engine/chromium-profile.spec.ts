import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pidsUsingProfile, releaseStaleProfile, sessionProfileDir } from './chromium-profile';

describe('chromium profile cleanup', () => {
  const dir = sessionProfileDir('/app/data/sessions', 'sophia-pilot');

  it('uses the LocalAuth folder of the session', () => {
    expect(dir).toBe('/app/data/sessions/session-sophia-pilot');
  });

  it('finds only the Chromium processes of this profile', () => {
    const procs = [
      { pid: 7, args: ['node', 'dist/main'] },
      { pid: 45305, args: ['/usr/lib/chromium/chromium', '--no-sandbox', `--user-data-dir=${dir}`] },
      { pid: 45326, args: ['/usr/lib/chromium/chromium', '--type=zygote', `--user-data-dir=${dir}/`] },
      { pid: 50000, args: ['/usr/lib/chromium/chromium', '--user-data-dir=/app/data/sessions/session-other'] },
      { pid: 50001, args: ['/usr/lib/chromium/chrome_crashpad_handler', '--database=/root/.config'] },
    ];
    expect(pidsUsingProfile(procs, dir, 7)).toEqual([45305, 45326]);
  });

  it('never kills the server itself', () => {
    expect(pidsUsingProfile([{ pid: 7, args: [`--user-data-dir=${dir}`] }], dir, 7)).toEqual([]);
  });

  it('kills the stale processes and removes the dangling lock links', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-'));
    fs.symlinkSync('9ba87f432c69-45305', path.join(tmp, 'SingletonLock'));
    fs.symlinkSync('/tmp/nowhere/SingletonSocket', path.join(tmp, 'SingletonSocket'));
    fs.writeFileSync(path.join(tmp, 'Preferences'), '{}');
    const killed: number[] = [];
    const r = await releaseStaleProfile(tmp, {
      processes: () => [{ pid: 45305, args: [`--user-data-dir=${tmp}`] }],
      kill: pid => killed.push(pid),
      wait: async () => {},
    });
    expect(killed).toEqual([45305]);
    expect(r).toEqual({ killed: 1, removed: 2 });
    expect(fs.readdirSync(tmp)).toEqual(['Preferences']);
  });

  it('nothing stale: nothing done', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-'));
    const r = await releaseStaleProfile(tmp, { processes: () => [], kill: () => {}, wait: async () => {} });
    expect(r).toEqual({ killed: 0, removed: 0 });
  });
});
