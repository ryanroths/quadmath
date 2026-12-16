// tools/launch_chrome.mjs: waits for a slow Chrome, starts a failed one once
// more and only once, and says so. No Chrome here: a stand-in (a node process)
// does what Chrome does, writes DevToolsActivePort in the profile it was given
// and lists one page on that port, or fails as each start of its plan says.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launchChrome } from './launch_chrome.mjs';
import { closeBrowsers, killBrowserTree } from './browser_guard.mjs';

const dir = mkdtempSync(join(tmpdir(), 'qm-launchtest-'));
after(() => { closeBrowsers(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { /* best effort */ } });

// PLAN: one word a start. up: at once. late: after 1.5 s. hang: no port, ever.
// exit: gone at once. nopage: a port with no page on it.
const STANDIN = `const fs = require('fs'), path = require('path'), http = require('http');
const log = process.env.STANDIN_LOG, profile = process.argv.find((a) => a.startsWith('--user-data-dir=')).slice(16);
fs.appendFileSync(log, JSON.stringify({ pid: process.pid, profile, args: process.argv.slice(1) }) + '\\n');
const n = fs.readFileSync(log, 'utf8').trim().split('\\n').length;
const how = process.env.STANDIN_PLAN.split(',')[n - 1];
console.error('stand-in ' + n + ': ' + how);
if (how === 'exit') process.exit(7);
setInterval(() => {}, 1000);
if (how !== 'hang') setTimeout(() => {
  const s = http.createServer((q, r) => r.end(JSON.stringify(how === 'nopage' ? [] : [{ type: 'page', webSocketDebuggerUrl: 'ws://stand-in/' + n }])));
  s.listen(0, '127.0.0.1', () => fs.writeFileSync(path.join(profile, 'DevToolsActivePort'), s.address().port + '\\n/devtools/browser/x'));
}, how === 'late' ? 1500 : 0);`;

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
let seq = 0;
async function launch(plan, waitMs) {
  const logFile = join(dir, `starts-${++seq}`);
  const said = [];
  const opts = { tag: 'standin', waitMs, log: (s) => said.push(s), spawnOpts: { env: { ...process.env, STANDIN_PLAN: plan, STANDIN_LOG: logFile } } };
  let run = null, error = null;
  try { run = await launchChrome(process.execPath, ['--eval=' + STANDIN, '--'], opts); } catch (e) { error = e; }
  const starts = existsSync(logFile) ? readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
  return { run, error, said, starts };
}
function stop(run) { killBrowserTree(run.child); rmSync(run.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }

test('a start that comes up is used, its time logged, with no second start', async () => {
  const r = await launch('up,up', 20000);
  assert.equal(r.error, null);
  assert.equal(r.starts.length, 1);
  assert.equal(r.run.page.webSocketDebuggerUrl, 'ws://stand-in/1');
  assert.equal(r.run.relaunched, false);
  assert.match(r.said.join('\n'), /^Chrome up in \d+ ms \(standin\)$/);
  assert.ok(r.starts[0].args.includes('about:blank'));
  stop(r.run);
});

test('a slow start is waited for, not started again', async () => {
  const r = await launch('late,up', 20000);
  assert.equal(r.error, null);
  assert.equal(r.starts.length, 1);
  assert.ok(r.run.ms >= 1500, `${r.run.ms} ms`);
  stop(r.run);
});

for (const [how, waitMs, why] of [['hang', 10000, /no DevTools port/], ['nopage', 10000, /no page on its DevTools port/], ['exit', 60000, /Chrome exited \(7\)/]]) {
  test(`a first start that fails (${how}) is killed and started once more, on a new profile, and it is said`, async () => {
    const r = await launch(`${how},up`, waitMs);
    assert.equal(r.error, null, r.error && r.error.message);
    assert.equal(r.starts.length, 2);
    assert.equal(r.run.relaunched, true);
    assert.equal(r.run.page.webSocketDebuggerUrl, 'ws://stand-in/2');
    assert.notEqual(r.starts[0].profile, r.starts[1].profile);
    assert.equal(alive(r.starts[0].pid), false, 'the first is gone');
    assert.equal(existsSync(r.starts[0].profile), false, 'and its profile');
    assert.match(r.said[0], /^CHROME RELAUNCHED \(standin\): /);
    assert.match(r.said[0], why);
    assert.match(r.said[1], /second start/);
    stop(r.run);
  });
}

test('two failed starts fail the test, with both reasons; there is no third', async () => {
  const r = await launch('exit,hang,up', 10000);
  assert.equal(r.run, null);
  assert.equal(r.starts.length, 2);
  assert.match(r.error.message, /twice[\s\S]*First: Chrome exited \(7\)[\s\S]*Second: no DevTools port/);
  for (const s of r.starts) assert.equal(alive(s.pid), false);
});

test('no such program fails at once; a page address is refused', async () => {
  await assert.rejects(launchChrome(join(dir, 'no-chrome-here'), [], { log: () => {} }), /Chrome did not start/);
  await assert.rejects(launchChrome(process.execPath, ['http://127.0.0.1/sim.html']), /about:blank only/);
  await assert.rejects(launchChrome(process.execPath, ['--remote-debugging-port=9222']), /sets --remote-debugging-port itself/);
});
