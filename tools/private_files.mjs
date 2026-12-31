// The pilot's own flight files (Trick Lab reps, run logs, cut clips, the rep
// pack) and the source's trick definitions: on the pilot's computer only,
// outside the repo and outside anything a local server serves from it.
//
//   QUADMATH_PRIVATE  the folder; without it D:/QuadMath-private on Windows,
//                     QuadMath-private in the home folder elsewhere
//
// Tests that fly them read them from here and skip where the folder is not
// (CI, any other computer). tools/test_no_flight_traces.mjs keeps them out of
// the repo.
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
export const PRIVATE_DIR = resolve(process.env.QUADMATH_PRIVATE
  || (process.platform === 'win32' ? 'D:/QuadMath-private' : join(homedir(), 'QuadMath-private')));

const same = process.platform === 'win32' ? (s) => s.toLowerCase() : (s) => s;
// A path as the disk has it, links followed, also for a file not there yet.
function real(p) {
  const full = resolve(p);
  if (existsSync(full)) return realpathSync.native(full);
  const up = dirname(full);
  return up === full ? full : join(real(up), full.slice(up.length));
}
// Is this path in the repo's folder?
export function inRepo(path, repo = REPO) {
  const p = same(real(path)), r = same(real(repo));
  return p === r || p.startsWith(r.endsWith(sep) ? r : r + sep);
}
// For a tool that writes flight data: the path, or an error inside the repo.
export function outsideRepo(path) {
  if (inRepo(path)) throw new Error('flight data stays outside the repo, not ' + path + ' (try ' + PRIVATE_DIR + ')');
  return path;
}
export function hasPrivate() { return existsSync(PRIVATE_DIR); }
// A private file's path. Where the folder is, a missing file is an error.
export function privateFile(name) {
  outsideRepo(PRIVATE_DIR);
  const p = join(PRIVATE_DIR, name);
  if (!existsSync(p)) throw new Error('missing private file ' + p);
  return p;
}
