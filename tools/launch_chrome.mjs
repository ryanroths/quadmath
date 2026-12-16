// Starts the Chrome a page test drives, and waits until it can be driven: its
// DevTools port is open and its blank page is listed.
//
// Why one helper: a CI runner's first Chrome can take over 10 s to open its
// port (seen five times on issue 364, each time the job's first launch, each
// time in a file that gave up at 10 s; the next launch came up every time).
//
// - The wait is LAUNCH_WAIT_MS from the spawn. It ends early if Chrome exits.
// - If Chrome exited or the wait ran out, it is started once more, and only
//   once. That is safe because nothing under test has run yet: the first
//   Chrome only ever had about:blank, it is killed first, and the second gets
//   a new profile and its own port. So a test must not put its own address in
//   args (refused here): a page opened by a launch that is then repeated would
//   run twice. Navigate after this returns.
// - Nothing is hidden: the time each launch took is logged, and so is a
//   relaunch with its reason. A second failure throws with both reasons.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnBrowser, killBrowserTree } from './browser_guard.mjs';

export const LAUNCH_WAIT_MS = 60000;
// Chrome's launcher can hand over to another process and exit: an exit counts
// once this long has gone by with no page.
const EXIT_GRACE_MS = 3000;
const POLL_MS = 100;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gone = (child) => child.exitCode !== null || child.signalCode !== null;

function removeDir(dir) {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { /* best effort */ }
}

// The port Chrome chose (port 0), from the file it writes in its profile: the
// port, a newline, the browser socket's path. 0 until both lines are there.
function portOf(profile) {
  try {
    const [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/);
    return path ? +port || 0 : 0;
  } catch (e) { return 0; }
}

async function pageOf(port) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) })).json();
    return list.find((p) => p.type === 'page' && p.webSocketDebuggerUrl) || null;
  } catch (e) { return null; }
}

// One start: { page, port, ... } once it can be driven, or { why } if not.
async function start(chrome, args, tag, waitMs, spawnOpts) {
  const profile = mkdtempSync(join(tmpdir(), `qm-${tag}-`));
  const t0 = Date.now();
  const child = spawnBrowser(chrome, [...args, '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { ...spawnOpts, stdio: ['ignore', 'ignore', 'pipe'] });
  const run = { child, profile, port: 0, page: null, ms: 0, why: '', noFile: false, err: '' };
  child.on('error', (e) => { run.why = 'Chrome did not start: ' + e.message; run.noFile = true; });
  child.stderr.on('data', (d) => { run.err = (run.err + d).slice(-4000); });
  let goneAt = 0;
  while (!run.why) {
    await sleep(POLL_MS);
    run.ms = Date.now() - t0;
    if (!run.port) run.port = portOf(profile);
    if (run.port) run.page = await pageOf(run.port);
    if (run.page) return run;
    if (gone(child) && !goneAt) goneAt = Date.now();
    if (goneAt && (Date.now() - goneAt >= EXIT_GRACE_MS || run.ms >= waitMs)) run.why = `Chrome exited (${child.signalCode || child.exitCode})`;
    else if (run.ms >= waitMs) run.why = run.port ? 'no page on its DevTools port' : 'no DevTools port';
    if (run.why) run.why += ` after ${Date.now() - t0} ms`;
  }
  return run;
}

async function discard(run) {
  killBrowserTree(run.child);
  for (let i = 0; i < 50 && run.child.pid && !gone(run.child); i++) await sleep(100);
  removeDir(run.profile);
}

// { child, profile, port, page, ms, relaunched, stderr() }. The caller stops
// child and removes profile when it is done, as with spawnBrowser.
//   tag        names the profile directory and the log lines
//   waitMs     how long each of the two starts may take
//   spawnOpts  more options for spawn (its stdio is set here)
export async function launchChrome(chrome, args, { tag = 'chrome', waitMs = LAUNCH_WAIT_MS, spawnOpts = {}, log = console.log } = {}) {
  for (const a of args) {
    if (!/^--/.test(a)) throw new Error(`launchChrome opens about:blank only, navigate after it returns (got "${a}")`);
    if (/^--(remote-debugging-port|user-data-dir)\b/.test(a)) throw new Error(`launchChrome sets ${a.split('=')[0]} itself`);
  }
  let first = '';
  for (const attempt of [1, 2]) {
    const run = await start(chrome, args, tag, waitMs, spawnOpts);
    if (run.page) {
      log(`Chrome up in ${run.ms} ms (${tag}${attempt === 2 ? ', second start' : ''})`);
      return { child: run.child, profile: run.profile, port: run.port, page: run.page, ms: run.ms, relaunched: attempt === 2, stderr: () => run.err };
    }
    await discard(run);
    const why = run.why + (run.err ? '\n' + run.err.slice(-400) : '');
    // No such program: starting it again cannot help.
    if (run.noFile) throw new Error(why);
    if (attempt === 2) throw new Error(`Chrome could not be driven, twice (${tag}).\nFirst: ${first}\nSecond: ${why}`);
    first = why;
    log(`CHROME RELAUNCHED (${tag}): ${why}`);
  }
}
