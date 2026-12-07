# Deploy the QuadMath site

The site is GitHub Pages behind Cloudflare, deployed by the **Deploy Pages**
workflow (`.github/workflows/pages.yml`) on every push to `main`. Pull request
runs only build it. The Workers deploy apart, after the site:
`workers/sim-leaderboard/DEPLOY.md` and `workers/sim-rooms/DEPLOY.md`.

This file is not published (`scripts/ci/build_pages_site.py` leaves root `.md`
files out).

## Cache layers, as measured on 2026-12-07

| Layer | What it keeps | Query string in its key? | Honours a client `no-cache`? | How long |
|---|---|---|---|---|
| Browser | everything | yes | n/a | `.js` and `.css`: 4 h (`max-age=14400`, Cloudflare's Browser Cache TTL, sent even on a 404). Everything else: 600 s, from the origin. |
| Cloudflare | `.js`, `.css` and other static types. `.wasm`, `.json`, `.txt` and `.html` are `DYNAMIC` (passed through). | yes | no | about 600 s (`expires` is its fetch time + 600 s) |
| Fastly (GitHub Pages' CDN) | everything | **no**: `?v=a`, `?v=b`, a random query and none all return one copy (one `x-github-request-id`) | no | until GitHub refreshes it on a deploy. Undocumented timing; it keeps objects past the origin's 600 s. |
| Origin (GitHub Pages) | | | | `Cache-Control: max-age=600`, `ETag: W/"<mtime hex>-<size hex>"`, `Vary: Accept-Encoding` |

What follows from it:

- The `?v=` stamps (`scripts/ci/stamp_asset_cache.py` for first-party files,
  `?v=SIM_CORE_VERSION` for `vendor/sim-core/`) get past the browser and
  Cloudflare, never past Fastly. Between a deploy and Fastly's refresh, a new
  stamped URL can be filled with the old bytes, and then Cloudflare keeps
  that for about 10 minutes and a browser for 4 hours.
- Nothing a page or a person sends gets past Cloudflare or Fastly: a reload,
  a hard reload and `fetch(url, {cache: 'reload'})` clear only the
  browser's own copy.
- The sim reads the Betaflight core's release off its wasm. If that is not
  the page's `SIM_CORE_VERSION`, it posts no run to any board and tells the
  pilot to reload in a few minutes (`sim.html` `coreIsOld`, `coreOffBoards`;
  a wasm it could not read is no proof, and posts as before). The console
  line `sim-core v0.10.0 (its wasm: plant 68, …)` names the release that
  actually loaded.

## Every site deploy

1. Merge to `main`. Watch **Deploy Pages** to green and note the merge sha
   (the next deploy's `prev` in step 4).

2. Probe Fastly until it has this deploy. A random `_probe` query misses
   Cloudflare (its key has the query) and Fastly ignores it, so the answer
   is Fastly's copy. Wait on the probe, not the clock.

   ```bash
   git fetch -q origin main   # origin/main is the merge, not your last fetch

   # A file this deploy changed: the ETag's size part must be git's size, in
   # hex (git holds text LF, as the Pages build checks it out).
   f=vendor/sim-core/sim-core.wasm
   curl -sI "https://quadmath.com/$f?_probe=$RANDOM" | grep -iE '^(last-modified|etag|x-cache|age):'
   printf 'git size %x\n' "$(git cat-file -s origin/main:$f)"

   # sim.html: Cloudflare adds a script to it, so compare the stamps it
   # carries, all of them (one file's stamp moves only when that file does).
   stamps='[A-Za-z0-9./_-]*\.(js|css)\?v=[0-9A-Za-z.-]*'
   curl -s "https://quadmath.com/sim.html?_probe=$RANDOM" | grep -oE "$stamps" | sort | md5sum
   git show origin/main:sim.html | grep -oE "$stamps" | sort | md5sum
   ```

   Fresh: `last-modified` is after the deploy and the sizes match (and the
   two stamp sums match). Probe a file this deploy changed; repeat every
   minute or two. If Fastly is still old after about 30 minutes, do **not** purge
   Cloudflare (it would refill from the old copy): re-run Deploy Pages, then
   probe again.

3. Purge Cloudflare: dashboard, quadmath.com, Caching, Configuration,
   **Purge Everything** (or a Custom Purge of the stamped URLs this deploy
   changed). That drops any new stamped URL Cloudflare filled with old bytes
   while Fastly was behind.

4. Check the real URLs, with no probe query: every stamped URL this deploy
   changed, as `sim.html` and the root modules name them, plus `sim-core.js`
   on a sim-core release (`sim.html` builds its URL from `SIM_CORE_VERSION`
   at run time). `prev` is the last deploy's merge sha (its step 1).

   ```bash
   cd "$(git rev-parse --show-toplevel)"
   : "${prev:?set prev to the merge sha of the last deploy}"
   stamps='[A-Za-z0-9./_-]*\.(js|css)\?v=[0-9A-Za-z.-]*'
   us=$(git diff "$prev" origin/main -- sim.html ':(glob)*.js' | grep '^+' | grep -oE "$stamps" | sort -u)
   if [ -n "$(git diff --name-only "$prev" origin/main -- vendor/sim-core)" ]; then
     ver=$(git show origin/main:sim.html | grep -oE "SIM_CORE_VERSION='[^']+'" | cut -d"'" -f2)
     us="$us vendor/sim-core/sim-core.js?v=$ver"
   fi
   echo "$(echo $us | wc -w) stamped URLs changed since $prev"
   for u in $us; do
     p=${u%%\?*}; p=${p#./}
     printf '%s git size %x\n' "$u" "$(git cat-file -s "origin/main:$p")"
     curl -sI "https://quadmath.com/$p?${u#*\?}" | grep -iE '^(cf-cache-status|etag|age):'
   done
   ```

   Each ETag's size is git's. A count of 0 on a deploy that changed code
   means `prev` is wrong.

5. Load the sim in a fresh profile (an incognito window, or a new Chrome
   profile): `https://quadmath.com/sim.html`. In the console: the
   `sim-core <release> (its wasm: …)` line names this release, no "did not
   load", and no "SIM UPDATED — THIS TAB GOT THE OLD CORE" toast. Fly one
   arm and land on the Betaflight core.

6. Then deploy the Workers this release needs, from their own DEPLOY.md.

## What a purge cannot reach

A browser that fetched a stamped file in the window keeps it for 4 hours:
Cloudflare's Browser Cache TTL sets `max-age=14400` on every `.js` and
`.css` it serves. To cut that to the origin's 600 s, set Cloudflare, Caching,
Configuration, **Browser Cache TTL** to "Respect Existing Headers" (Ryan's
call: it costs more requests to the origin).

## Vendoring a sim-core release

- `?v=SIM_CORE_VERSION` is the release tag, not a hash of the bytes. Never
  vendor different bytes under a tag already shipped (v0.4.0 was, at
  57c274b and again at 58214f7): a cache holding the first copy serves it
  for the second.
- Add the release's row to `SIM_CORE_RELEASES` in `sim-core-adapter.js`: its
  wasm's plant, FC and state block lengths and whether it takes ramps.
  `tools/test_sim_core.mjs` reads the vendored wasm and fails until the row
  is there. A release whose wasm reads exactly as the last one's (v0.6.0,
  v0.7.0 and v0.8.0 shipped one wasm) cannot be told apart this way: it
  needs a version export in sim-core first.
- Deploy it with the steps above. The probe in step 2 matters most here: the
  wasm, airframes and configs are `DYNAMIC` at Cloudflare, so Fastly's copy
  is what every visitor gets.
